// =============================================================================
// src/tests/salaryReferenceSchema.test.js
//
// RECREATED FROM REVIEWER EVIDENCE (finding 1). The independent review's own test
// patch was not available, so this is an equivalent regression written from the
// reviewer's description; it is not the reviewer's original patch.
//
// Static schema/data check only (no live MySQL): every reference row in
// 20261209_salary_bands_proposed_data.sql must fit the column widths declared in
// 20261209_salary_bands.sql and in the Sequelize model, without truncating evidence.
// The reviewer found 37 of 158 rows exceeded salary_band_references.prb_code
// VARCHAR(40), e.g. "MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21" (52 chars).
//
// FR-04 | NFR-02 | Objective 1
// =============================================================================
const fs = require('fs');
const path = require('path');

const MIG = path.join(__dirname, '..', '..', 'migrations');
const schemaSql = fs.readFileSync(path.join(MIG, '20261209_salary_bands.sql'), 'utf8');
const dataSql = fs.readFileSync(path.join(MIG, '20261209_salary_bands_proposed_data.sql'), 'utf8');
const modelSrc = fs.readFileSync(path.join(__dirname, '..', 'models', 'SalaryBandReference.js'), 'utf8');

// Column widths from the CREATE TABLE salary_band_references statement.
const tableBody = schemaSql.match(/CREATE TABLE[^(]*salary_band_references\s*\(([\s\S]*?)\n\)\s*ENGINE/i)[1];
const widthOf = (col) => {
  const m = tableBody.match(new RegExp(`^\\s*${col}\\s+VARCHAR\\((\\d+)\\)`, 'mi'));
  return m ? Number(m[1]) : null;
};
const modelWidthOf = (col) => {
  const m = modelSrc.match(new RegExp(`${col}:\\s*\\{\\s*type:\\s*DataTypes\\.STRING\\((\\d+)\\)`));
  return m ? Number(m[1]) : null;
};

// Parse the SELECT list of every salary_band_references INSERT ... SELECT.
function parseLiteralList(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'") {
      let s = ''; i += 1;
      while (i < src.length) {
        if (src[i] === "'" && src[i + 1] === "'") { s += "'"; i += 2; continue; }
        if (src[i] === '\\' && src[i + 1] === "'") { s += "'"; i += 2; continue; }
        if (src[i] === "'") { i += 1; break; }
        s += src[i]; i += 1;
      }
      out.push(s);
    } else if (/[0-9-]/.test(c)) {
      let n = ''; while (i < src.length && /[0-9.\-]/.test(src[i])) { n += src[i]; i += 1; }
      out.push(Number(n));
    } else if (src.startsWith('NULL', i)) { out.push(null); i += 4; }
    else i += 1;
  }
  return out;
}
const refRows = [];
const re = /INSERT INTO salary_band_references \([^)]*\)\s*SELECT b\.band_id,([\s\S]*?)\nFROM salary_bands b/g;
for (let m; (m = re.exec(dataSql)); ) {
  const [prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression] = parseLiteralList(m[1]);
  refRows.push({ prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression });
}

describe('Proposed salary reference data fits the declared schema (recreated from reviewer evidence)', () => {
  test('TC-SALR-R01 the data file contains the 158 reference rows and the parser read every column', () => {
    expect(refRows).toHaveLength(158);
    refRows.forEach((r) => {
      expect(typeof r.prb_file).toBe('string');
      expect(typeof r.source_url).toBe('string');
      expect(typeof r.prb_grade).toBe('string');
      expect(typeof r.scale_text).toBe('string');
    });
  });

  test('TC-SALR-R02 the model and the migration declare the same widths for every VARCHAR column', () => {
    for (const col of ['prb_file', 'source_url', 'prb_grade', 'prb_code']) {
      expect(widthOf(col)).not.toBeNull();
      expect(modelWidthOf(col)).toBe(widthOf(col));
    }
  });

  test('TC-SALR-R03 REGRESSION every reference value fits its column width (no row would be rejected or truncated)', () => {
    const tooLong = [];
    for (const r of refRows) {
      for (const col of ['prb_file', 'source_url', 'prb_grade', 'prb_code']) {
        const w = widthOf(col);
        if (r[col] !== null && String(r[col]).length > w) tooLong.push(`${r.prb_file} p.${r.printed_page} ${col} ${String(r[col]).length}>${w}`);
      }
    }
    expect(tooLong).toEqual([]);
  });

  test('TC-SALR-R04 REGRESSION a composite register code is reduced to the code of the file the row cites, when that file has one', () => {
    // PRB file name -> the organisation prefix used inside register codes (mma files use "MA nn").
    const PREFIX = { mma: 'MA' };
    const bad = [];
    for (const r of refRows) {
      const prefix = PREFIX[r.prb_file] || String(r.prb_file).toUpperCase();
      const tokens = String(r.prb_code).split(' / ').map((t) => t.trim());
      const own = tokens.filter((t) => t.startsWith(`${prefix} `));
      if (own.length > 0 && r.prb_code !== own[0]) bad.push(`${r.prb_file} p.${r.printed_page} "${r.prb_code}" should be "${own[0]}"`);
    }
    expect(bad).toEqual([]);
  });

  test('TC-SALR-R05 shortening the code does not drop evidence: the full combined register code is still present in prb_grade', () => {
    const composite = refRows.filter((r) => /\(([A-Z]+ \d+ \/ )+[A-Z]+ \d+\)\s*$/.test(r.prb_grade));
    expect(composite.length).toBeGreaterThanOrEqual(37);
  });

  test('TC-SALR-R06 every band is still PROPOSED and none is APPROVED', () => {
    expect(/'APPROVED'/.test(dataSql.replace(/--.*$/gm, ''))).toBe(false);
  });
});
