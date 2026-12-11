// =============================================================================
// src/middleware/blockJobTitle.js
//
// Rejects assigning a blocked job title (config/blockedJobTitles.js):
//   blockJobTitle('create') - POST /api/employees: any blocked title is refused.
//   blockJobTitle('update') - PUT /api/employees/:id/profile: refused only when the title would CHANGE to a
//                             blocked one. An existing holder who leaves the title unchanged is not affected,
//                             so unrelated edits still save.
// Comparison is on the normalised title (case, spaces), so custom-entry variants cannot bypass it.
// FR-04 | NFR-03
// =============================================================================
const { EmployeeProfile } = require('../models');
const { blockedEntry, normaliseTitle } = require('../config/blockedJobTitles');

const refuse = (res, entry) => res.status(400).json({
  success: false, code: 'JOB_TITLE_NOT_AVAILABLE', field: 'job_title', message: entry.reason,
});

const blockJobTitle = (mode) => async (req, res, next) => {
  try {
    const incoming = req.body ? req.body.job_title : undefined;
    if (incoming === undefined || incoming === null) return next();
    const entry = blockedEntry(incoming);
    if (!entry) return next();
    if (mode === 'update') {
      const profile = await EmployeeProfile.findByPk(req.params.id, { attributes: ['profile_id', 'job_title'] });
      if (profile && normaliseTitle(profile.job_title) === normaliseTitle(incoming)) return next();   // unchanged existing holder
    }
    return refuse(res, entry);
  } catch (err) {
    console.error('[blockJobTitle]', err.message);
    return res.status(500).json({ success: false, message: 'Could not validate the job title.' });
  }
};

module.exports = blockJobTitle;
