// =============================================================================
// src/services/qualificationBar.js
//
// Some printed PRB scales contain a "qualification bar" (QB): the report prints a bar between two salary points
// (for example "52300 QB 53400"). The bar is part of the PRB scale itself, so the points above it stay inside the
// company reference band (Option A). This module only DESCRIBES the bar as source context, derived from the stored
// scale text, so every comparator that prints one is described the same way.
//
// WORDING RULE. Whether a condition for crossing the bar is printed depends on the reference: for example MITD
// paragraph 49.19 states a degree condition, and that sentence is already stored with the four training-family
// references. So this module never says that PRB prints no qualification. It reports the bar, says it is non-binding
// PRB context, and the UI adds either the recorded condition or "no condition is recorded in the reviewed evidence".
//
// EVIDENCE RULE. The stored reference row is never altered or hidden. Derived fields are ADDED beside it:
//   qualification_bar              { from, to, note } from scale_text
//   qualification_bar_source_text  the stored sentence, when it describes crossing the bar
//   beyond_maximum_progression     the stored progression text unless it only describes the bar
// conditional_progression itself is returned exactly as stored, so approvals can be bound to the original evidence.
// Progression BEYOND the printed maximum remains a separate notion.
// =============================================================================
const NOTE_TAIL = 'This is PRB source context, not a company requirement.';

const fmt = (n) => Number(n).toLocaleString('en-MU');

/** Returns { from, to, note } for the first "<n> QB <n>" in a scale text, or null when the scale prints no bar. */
const qualificationBar = (scaleText) => {
  const m = /(\d[\d,]*)\s+QB\s+(\d[\d,]*)/.exec(String(scaleText || ''));
  if (!m) return null;
  const from = Number(m[1].replace(/,/g, '')); const to = Number(m[2].replace(/,/g, ''));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return {
    from, to,
    note: `The PRB scale prints a qualification bar between Rs ${fmt(from)} and Rs ${fmt(to)}; salary points above it are inside the printed scale. ${NOTE_TAIL}`,
  };
};

// A stored conditional_progression that only describes crossing the printed qualification bar is source context INSIDE
// the printed scale, not progression beyond its maximum.
const isBarText = (text) => /qualification bar|\bQB\b/i.test(String(text || ''));

/** Adds the derived notions beside the stored row. It never changes conditional_progression. */
const describeReference = (r) => {
  const prog = r.conditional_progression || null;
  const barText = prog && isBarText(prog) ? prog : null;
  return {
    qualification_bar: qualificationBar(r.scale_text),
    qualification_bar_source_text: barText,
    beyond_maximum_progression: barText ? null : prog,
  };
};

module.exports = { qualificationBar, describeReference, isBarText };
