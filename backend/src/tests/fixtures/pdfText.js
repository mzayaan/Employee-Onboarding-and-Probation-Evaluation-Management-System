'use strict';
// Test helper: extract the text and page count from a PDFKit-generated buffer without external tools.
// PDFKit writes FlateDecode content streams whose standard-font text is hex strings in TJ/Tj operators.
const zlib = require('zlib');

function streams(buf) {
  const out = [];
  const raw = buf.toString('latin1');
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    const chunk = buf.subarray(start, end);
    try { out.push(zlib.inflateSync(chunk).toString('latin1')); } catch { /* not a Flate stream */ }
    re.lastIndex = end + 9; // past 'endstream'
  }
  return out;
}

const hexToText = (hex) => Buffer.from(hex, 'hex').toString('latin1');

/** One string per page, in drawing order, lines joined with newlines. */
function pdfPages(buf) {
  return streams(buf)
    .filter((s) => /\bTJ\b|\bTj\b/.test(s))
    .map((s) => {
      const lines = [];
      for (const t of s.matchAll(/\[((?:<[0-9a-fA-F]*>|-?[\d.]+|\s)+)\]\s*TJ/g)) {
        lines.push([...t[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexToText(x[1])).join(''));
      }
      for (const t of s.matchAll(/<([0-9a-fA-F]*)>\s*Tj/g)) lines.push(hexToText(t[1]));
      return lines.join('\n');
    });
}

const pdfText = (buf) => pdfPages(buf).join('\n');
const pageCount = (buf) => (buf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;

module.exports = { pdfText, pdfPages, pageCount };
