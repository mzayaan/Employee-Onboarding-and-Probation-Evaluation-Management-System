// =============================================================================
// src/models/index.js
// Loads all 25 Sequelize models and defines associations
// This is the single entry point for all model imports in the application.
// Updated: added LeaveBalance model; added Director/Department manager
//          associations for lecturer requirements
// Updated: added Contract and HRDCTrainingLog models for Mauritius compliance
//          (WRA 2019 probation rules, HRDC training levy tracking)
// Updated: added TaxDeclaration model for MRA Employee Declaration Form (EDF)
// Updated: added SystemConfig model for dynamic statutory minimum salary
//          configuration (Spec s.2.2 — effective-dated salary baseline storage)
// =============================================================================

const sequelize = require('../config/database');

// ── Import all models ──────────────────────────────────────────────────────
const Department          = require('./Department');
const User                = require('./User');
const EmployeeProfile     = require('./EmployeeProfile');
const DocumentType        = require('./DocumentType');
const OnboardingDocument  = require('./OnboardingDocument');
const OnboardingTask      = require('./OnboardingTask');
const TaskAssignment      = require('./TaskAssignment');
const EvaluationCriterion = require('./EvaluationCriterion');
const ProbationPeriod     = require('./ProbationPeriod');
const EvaluationCheckpoint = require('./EvaluationCheckpoint');
const ManagerEvaluation   = require('./ManagerEvaluation');
const EvaluationScore     = require('./EvaluationScore');
const SelfAssessment      = require('./SelfAssessment');
const SelfAssessmentScore = require('./SelfAssessmentScore');
const FinalRecommendation    = require('./FinalRecommendation');
const RecommendationRevision = require('./RecommendationRevision');
const PerformanceNote        = require('./PerformanceNote');
const GeneratedReport     = require('./GeneratedReport');
const Notification        = require('./Notification');
const AuditLog            = require('./AuditLog');
const AttendanceRecord    = require('./AttendanceRecord');
const LeaveBalance        = require('./LeaveBalance');
const Contract            = require('./Contract');
const HRDCTrainingLog     = require('./HRDCTrainingLog');
const TaxDeclaration      = require('./TaxDeclaration');
const SystemConfig        = require('./SystemConfig');
const SalaryBand          = require('./SalaryBand');
const SalaryBandReference = require('./SalaryBandReference');
const SalaryPolicySetting = require('./SalaryPolicySetting');
const DevelopmentReview   = require('./DevelopmentReview');
const CompanyLetterSetting = require('./CompanyLetterSetting');
const ConfirmationLetter   = require('./ConfirmationLetter');

// =============================================================================
// ASSOCIATIONS
// =============================================================================

// ── Department ↔ User (dedicated manager — one per dept) ─────────────────
// UNIQUE on Department.manager_id enforces one-manager-per-department at DB level
Department.belongsTo(User, {
  foreignKey: 'manager_id',
  as: 'departmentManager',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
User.hasOne(Department, {
  foreignKey: 'manager_id',
  as: 'managedDepartment',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});

// ── Department ↔ OnboardingTask (departmental constraint) ────────────────
Department.hasMany(OnboardingTask, {
  foreignKey: 'department_id',
  as: 'departmentTasks',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
OnboardingTask.belongsTo(Department, {
  foreignKey: 'department_id',
  as: 'department',
});

// ── Department ↔ EmployeeProfile ──────────────────────────────────────────
Department.hasMany(EmployeeProfile, {
  foreignKey: 'department_id',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
EmployeeProfile.belongsTo(Department, {
  foreignKey: 'department_id',
  as: 'department',
});

// ── User ↔ EmployeeProfile (as employee) ─────────────────────────────────
User.hasOne(EmployeeProfile, {
  foreignKey: 'user_id',
  as: 'employeeProfile',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
EmployeeProfile.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
});

// ── User ↔ EmployeeProfile (as manager) ──────────────────────────────────
User.hasMany(EmployeeProfile, {
  foreignKey: 'manager_id',
  as: 'managedEmployees',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
EmployeeProfile.belongsTo(User, {
  foreignKey: 'manager_id',
  as: 'manager',
});

// ── DocumentType ↔ OnboardingDocument ────────────────────────────────────
DocumentType.hasMany(OnboardingDocument, {
  foreignKey: 'document_type_id',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
OnboardingDocument.belongsTo(DocumentType, {
  foreignKey: 'document_type_id',
  as: 'documentType',
});

// ── EmployeeProfile ↔ OnboardingDocument ─────────────────────────────────
EmployeeProfile.hasMany(OnboardingDocument, {
  foreignKey: 'profile_id',
  as: 'documents',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
OnboardingDocument.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── User (HR) ↔ OnboardingDocument (reviewer) ────────────────────────────
User.hasMany(OnboardingDocument, {
  foreignKey: 'reviewed_by',
  as: 'reviewedDocuments',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
OnboardingDocument.belongsTo(User, {
  foreignKey: 'reviewed_by',
  as: 'reviewer',
});

// ── User ↔ OnboardingTask (creator) ──────────────────────────────────────
User.hasMany(OnboardingTask, {
  foreignKey: 'created_by',
  as: 'createdTasks',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
OnboardingTask.belongsTo(User, {
  foreignKey: 'created_by',
  as: 'creator',
});

// ── EmployeeProfile ↔ TaskAssignment ─────────────────────────────────────
EmployeeProfile.hasMany(TaskAssignment, {
  foreignKey: 'profile_id',
  as: 'taskAssignments',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
TaskAssignment.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── OnboardingTask ↔ TaskAssignment ──────────────────────────────────────
OnboardingTask.hasMany(TaskAssignment, {
  foreignKey: 'task_id',
  as: 'assignments',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
TaskAssignment.belongsTo(OnboardingTask, {
  foreignKey: 'task_id',
  as: 'task',
});

// ── User ↔ TaskAssignment (assigner) ─────────────────────────────────────
User.hasMany(TaskAssignment, {
  foreignKey: 'assigned_by',
  as: 'assignedTasks',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
TaskAssignment.belongsTo(User, {
  foreignKey: 'assigned_by',
  as: 'assigner',
});

// ── User ↔ EvaluationCriterion (creator) ─────────────────────────────────
User.hasMany(EvaluationCriterion, {
  foreignKey: 'created_by',
  as: 'createdCriteria',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
EvaluationCriterion.belongsTo(User, {
  foreignKey: 'created_by',
  as: 'creator',
});

// ── EmployeeProfile ↔ ProbationPeriod ────────────────────────────────────
EmployeeProfile.hasMany(ProbationPeriod, {
  foreignKey: 'profile_id',
  as: 'probationPeriods',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
ProbationPeriod.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── ProbationPeriod ↔ EvaluationCheckpoint ───────────────────────────────
ProbationPeriod.hasMany(EvaluationCheckpoint, {
  foreignKey: 'period_id',
  as: 'checkpoints',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
EvaluationCheckpoint.belongsTo(ProbationPeriod, {
  foreignKey: 'period_id',
  as: 'probationPeriod',
});

// ── EvaluationCheckpoint ↔ ManagerEvaluation (1:1) ───────────────────────
EvaluationCheckpoint.hasOne(ManagerEvaluation, {
  foreignKey: 'checkpoint_id',
  as: 'managerEvaluation',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
ManagerEvaluation.belongsTo(EvaluationCheckpoint, {
  foreignKey: 'checkpoint_id',
  as: 'checkpoint',
});

// ── User ↔ ManagerEvaluation (evaluator) ─────────────────────────────────
User.hasMany(ManagerEvaluation, {
  foreignKey: 'evaluated_by',
  as: 'submittedEvaluations',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
ManagerEvaluation.belongsTo(User, {
  foreignKey: 'evaluated_by',
  as: 'evaluator',
});

// ── ManagerEvaluation ↔ EvaluationScore ──────────────────────────────────
ManagerEvaluation.hasMany(EvaluationScore, {
  foreignKey: 'eval_id',
  as: 'scores',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
EvaluationScore.belongsTo(ManagerEvaluation, {
  foreignKey: 'eval_id',
  as: 'managerEvaluation',
});

// ── EvaluationCriterion ↔ EvaluationScore ────────────────────────────────
EvaluationCriterion.hasMany(EvaluationScore, {
  foreignKey: 'criterion_id',
  as: 'evaluationScores',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
EvaluationScore.belongsTo(EvaluationCriterion, {
  foreignKey: 'criterion_id',
  as: 'criterion',
});

// ── EvaluationCheckpoint ↔ SelfAssessment (1:1) ──────────────────────────
EvaluationCheckpoint.hasOne(SelfAssessment, {
  foreignKey: 'checkpoint_id',
  as: 'selfAssessment',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
SelfAssessment.belongsTo(EvaluationCheckpoint, {
  foreignKey: 'checkpoint_id',
  as: 'checkpoint',
});

// ── EmployeeProfile ↔ SelfAssessment ─────────────────────────────────────
EmployeeProfile.hasMany(SelfAssessment, {
  foreignKey: 'employee_profile_id',
  as: 'selfAssessments',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
SelfAssessment.belongsTo(EmployeeProfile, {
  foreignKey: 'employee_profile_id',
  as: 'employeeProfile',
});

// ── SelfAssessment ↔ SelfAssessmentScore ─────────────────────────────────
SelfAssessment.hasMany(SelfAssessmentScore, {
  foreignKey: 'assessment_id',
  as: 'scores',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
SelfAssessmentScore.belongsTo(SelfAssessment, {
  foreignKey: 'assessment_id',
  as: 'selfAssessment',
});

// ── EvaluationCriterion ↔ SelfAssessmentScore ────────────────────────────
EvaluationCriterion.hasMany(SelfAssessmentScore, {
  foreignKey: 'criterion_id',
  as: 'selfAssessmentScores',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
SelfAssessmentScore.belongsTo(EvaluationCriterion, {
  foreignKey: 'criterion_id',
  as: 'criterion',
});

// ── ProbationPeriod self-reference (extension chain) ─────────────────────
ProbationPeriod.belongsTo(ProbationPeriod, {
  foreignKey: 'parent_period_id',
  as: 'parentPeriod',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
ProbationPeriod.hasMany(ProbationPeriod, {
  foreignKey: 'parent_period_id',
  as: 'extensionPeriods',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});

// ── ProbationPeriod ↔ FinalRecommendation (1:many — one per approval cycle) ──
// A period can have multiple FinalRecommendation rows when probation is extended
// and a new cycle is opened.  Each row carries a cycle_number so the current
// active record can be identified by selecting the highest cycle_number or the
// latest APPROVED record.  Callers must NOT use a 1:1 (hasOne) alias; they must
// use the 'finalRecommendations' array alias and select the relevant cycle.
ProbationPeriod.hasMany(FinalRecommendation, {
  foreignKey: 'period_id',
  as: 'finalRecommendations',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
FinalRecommendation.belongsTo(ProbationPeriod, {
  foreignKey: 'period_id',
  as: 'probationPeriod',
});

// ── User ↔ FinalRecommendation (generator / backward compat) ─────────────
User.hasMany(FinalRecommendation, {
  foreignKey: 'generated_by',
  as: 'generatedRecommendations',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
FinalRecommendation.belongsTo(User, {
  foreignKey: 'generated_by',
  as: 'generatedByUser',
});

// ── User (manager) ↔ FinalRecommendation (submitter) ─────────────────────
User.hasMany(FinalRecommendation, {
  foreignKey: 'submitted_by',
  as: 'submittedRecommendations',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
FinalRecommendation.belongsTo(User, {
  foreignKey: 'submitted_by',
  as: 'submittedByManager',
});

// ── User (HR) ↔ FinalRecommendation (endorser) ───────────────────────────
User.hasMany(FinalRecommendation, {
  foreignKey: 'endorsed_by',
  as: 'endorsedRecommendations',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
FinalRecommendation.belongsTo(User, {
  foreignKey: 'endorsed_by',
  as: 'endorsedByHR',
});

// ── User (Director) ↔ FinalRecommendation (approver) ─────────────────────
User.hasMany(FinalRecommendation, {
  foreignKey: 'director_id',
  as: 'directorDecisions',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
FinalRecommendation.belongsTo(User, {
  foreignKey: 'director_id',
  as: 'director',
});

// ── FinalRecommendation ↔ RecommendationRevision (G08 audit trail) ───────
FinalRecommendation.hasMany(RecommendationRevision, {
  foreignKey: 'rec_id',
  as: 'revisions',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
RecommendationRevision.belongsTo(FinalRecommendation, {
  foreignKey: 'rec_id',
  as: 'recommendation',
});
// ── User (actor) ↔ RecommendationRevision ────────────────────────────────
User.hasMany(RecommendationRevision, {
  foreignKey: 'actor_id',
  as: 'recommendationRevisions',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
RecommendationRevision.belongsTo(User, {
  foreignKey: 'actor_id',
  as: 'actor',
});

// ── EmployeeProfile ↔ PerformanceNote ────────────────────────────────────
EmployeeProfile.hasMany(PerformanceNote, {
  foreignKey: 'profile_id',
  as: 'performanceNotes',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
PerformanceNote.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── User ↔ PerformanceNote (recorder) ────────────────────────────────────
User.hasMany(PerformanceNote, {
  foreignKey: 'recorded_by',
  as: 'recordedNotes',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
PerformanceNote.belongsTo(User, {
  foreignKey: 'recorded_by',
  as: 'recorder',
});

// ── EvaluationCheckpoint ↔ PerformanceNote (optional link) ───────────────
EvaluationCheckpoint.hasMany(PerformanceNote, {
  foreignKey: 'evaluation_period_id',
  as: 'performanceNotes',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
PerformanceNote.belongsTo(EvaluationCheckpoint, {
  foreignKey: 'evaluation_period_id',
  as: 'checkpoint',
});

// ── DevelopmentReview associations ───────────────────────────────────────
EmployeeProfile.hasMany(DevelopmentReview, {
  foreignKey: 'profile_id',
  as: 'developmentReviews',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
DevelopmentReview.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});
User.hasMany(DevelopmentReview, {
  foreignKey: 'reviewed_by',
  as: 'conductedReviews',
});
DevelopmentReview.belongsTo(User, {
  foreignKey: 'reviewed_by',
  as: 'reviewer',
});
EvaluationCheckpoint.hasMany(DevelopmentReview, {
  foreignKey: 'checkpoint_id',
  as: 'developmentReviews',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
DevelopmentReview.belongsTo(EvaluationCheckpoint, {
  foreignKey: 'checkpoint_id',
  as: 'checkpoint',
});

// ── ProbationPeriod ↔ GeneratedReport ────────────────────────────────────
ProbationPeriod.hasMany(GeneratedReport, {
  foreignKey: 'period_id',
  as: 'generatedReports',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
GeneratedReport.belongsTo(ProbationPeriod, {
  foreignKey: 'period_id',
  as: 'probationPeriod',
});

// ── User ↔ GeneratedReport (generator) ───────────────────────────────────
User.hasMany(GeneratedReport, {
  foreignKey: 'generated_by',
  as: 'generatedReports',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
GeneratedReport.belongsTo(User, {
  foreignKey: 'generated_by',
  as: 'generatedByUser',
});

// ── User ↔ Notification ───────────────────────────────────────────────────
User.hasMany(Notification, {
  foreignKey: 'user_id',
  as: 'notifications',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
Notification.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'recipient',
});

// ── User ↔ AuditLog ───────────────────────────────────────────────────────
User.hasMany(AuditLog, {
  foreignKey: 'user_id',
  as: 'auditLogs',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
AuditLog.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'actor',
});

// ── EmployeeProfile ↔ LeaveBalance ───────────────────────────────────────
EmployeeProfile.hasMany(LeaveBalance, {
  foreignKey: 'profile_id',
  as: 'leaveBalances',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
LeaveBalance.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── ProbationPeriod ↔ AttendanceRecord ────────────────────────────────────
ProbationPeriod.hasMany(AttendanceRecord, {
  foreignKey: 'period_id',
  as: 'attendanceRecords',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
AttendanceRecord.belongsTo(ProbationPeriod, {
  foreignKey: 'period_id',
  as: 'probationPeriod',
});

// ── User ↔ AttendanceRecord (recorder) ───────────────────────────────────
User.hasMany(AttendanceRecord, {
  foreignKey: 'recorded_by',
  as: 'recordedAttendance',
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});
AttendanceRecord.belongsTo(User, {
  foreignKey: 'recorded_by',
  as: 'recorder',
});

// ── EmployeeProfile ↔ Contract (1:1) ─────────────────────────────────────
EmployeeProfile.hasOne(Contract, {
  foreignKey: 'profile_id',
  as: 'contract',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
Contract.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── EmployeeProfile ↔ TaxDeclaration (1:1) ───────────────────────────
// One MRA EDF declaration per employee at any time (UNIQUE on profile_id)
EmployeeProfile.hasOne(TaxDeclaration, {
  foreignKey: 'profile_id',
  as: 'taxDeclaration',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
TaxDeclaration.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── EmployeeProfile ↔ HRDCTrainingLog (1:many) ───────────────────────────
EmployeeProfile.hasMany(HRDCTrainingLog, {
  foreignKey: 'profile_id',
  as: 'trainingLogs',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
HRDCTrainingLog.belongsTo(EmployeeProfile, {
  foreignKey: 'profile_id',
  as: 'employeeProfile',
});

// ── User (SYSTEM_ADMIN) ↔ SystemConfig (updated_by) ─────────────────────
// Records which SYSTEM_ADMIN created each salary configuration row.
// updated_by is nullable — the initial seed row has no actor.
User.hasMany(SystemConfig, {
  foreignKey: 'updated_by',
  as: 'systemConfigs',
  onDelete: 'SET NULL',
  onUpdate: 'CASCADE',
});
SystemConfig.belongsTo(User, {
  foreignKey: 'updated_by',
  as: 'updatedByUser',
});

// ── SalaryBand ↔ SalaryBandReference ─────────────────────────────────────
SalaryBand.hasMany(SalaryBandReference, { foreignKey: 'band_id', as: 'references', onDelete: 'CASCADE' });
SalaryBandReference.belongsTo(SalaryBand, { foreignKey: 'band_id', as: 'band' });

// =============================================================================
// EXPORTS
// =============================================================================

module.exports = {
  sequelize,
  Department,
  User,
  EmployeeProfile,
  DocumentType,
  OnboardingDocument,
  OnboardingTask,
  TaskAssignment,
  EvaluationCriterion,
  ProbationPeriod,
  EvaluationCheckpoint,
  ManagerEvaluation,
  EvaluationScore,
  SelfAssessment,
  SelfAssessmentScore,
  FinalRecommendation,
  RecommendationRevision,
  PerformanceNote,
  GeneratedReport,
  Notification,
  AuditLog,
  AttendanceRecord,
  LeaveBalance,
  Contract,
  HRDCTrainingLog,
  TaxDeclaration,
  SystemConfig,
  SalaryBand,
  SalaryBandReference,
  SalaryPolicySetting,
  DevelopmentReview,
  CompanyLetterSetting,
  ConfirmationLetter,
};
