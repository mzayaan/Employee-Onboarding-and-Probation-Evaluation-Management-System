// =============================================================================
// src/App.jsx
// Root routing configuration.
// ─ Public routes: /login
// ─ Protected HR routes:       /hr/*       → HR_ADMIN only
// ─ Protected Manager routes:  /manager/*  → LINE_MANAGER only
// ─ Protected Employee routes: /employee/* → NEW_EMPLOYEE only
// ─ Protected Admin routes:    /admin/*    → SYSTEM_ADMIN only
// ─ / → redirects to role-specific dashboard once authenticated
// =============================================================================

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

import { AuthProvider, useAuth } from '@/context/AuthContext'
import ProtectedRoute             from '@/routes/ProtectedRoute'

// Auth pages
import LoginPage          from '@/pages/auth/LoginPage'
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage'
import ResetPasswordPage  from '@/pages/auth/ResetPasswordPage'
import UnauthorizedPage   from '@/pages/auth/UnauthorizedPage'

// Role dashboards
import HRDashboard       from '@/pages/hr/HRDashboard'
import ManagerDashboard  from '@/pages/manager/ManagerDashboard'
import EmployeeDashboard from '@/pages/employee/EmployeeDashboard'
import AdminDashboard    from '@/pages/admin/AdminDashboard'

// Admin — Criteria configuration (Block 7)
import CriteriaConfigPage from '@/pages/admin/CriteriaConfigPage'

// Admin — Audit log (Block 8 — Phase 4)
import AuditLogPage from '@/pages/admin/AuditLogPage'

// Admin — User management (FR-01 / Task #29)
import UserManagementPage from '@/pages/admin/UserManagementPage'

// Manager — Phase 4 evaluation pages
import MyTeamPage         from '@/pages/manager/MyTeamPage'
import EvaluationFormPage from '@/pages/manager/EvaluationFormPage'

// Manager — Evaluations list (Phase 4)
import ManagerEvaluationsPage from '@/pages/manager/ManagerEvaluationsPage'

// Manager — Task assignment (Phase 3/4 gap)
import ManagerTasksPage from '@/pages/manager/ManagerTasksPage'

// Manager — Submitted recommendations (Block 9 — three-stage approval)
import ManagerRecommendationsPage from '@/pages/manager/ManagerRecommendationsPage'

// Attendance — HR Admin + Line Manager (FR-12)
import AttendanceLogPage      from '@/pages/attendance/AttendanceLogPage'
import AttendanceOverviewPage from '@/pages/attendance/AttendanceOverviewPage'

// Employee — Self-assessment (Block 8 — Phase 4)
import SelfAssessmentPage from '@/pages/employee/assessments/SelfAssessmentPage'

// HR — Employee management (Block 4)
import EmployeeListPage   from '@/pages/hr/employees/EmployeeListPage'
import AddEmployeePage    from '@/pages/hr/employees/AddEmployeePage'
import EmployeeDetailPage from '@/pages/hr/employees/EmployeeDetailPage'

// HR — Document review (Block 4)
import DocumentReviewPage from '@/pages/hr/documents/DocumentReviewPage'

// HR — Task management (Block 5)
import TaskManagementPage from '@/pages/hr/tasks/TaskManagementPage'

// HR — Department management (Block 8 — lecturer requirement: one manager per dept)
import DepartmentManagementPage from '@/pages/hr/departments/DepartmentManagementPage'

// HR — Recommendation review queue (Block 9 — 3-stage Director approval)
import HRRecommendationsPage from '@/pages/hr/recommendations/HRRecommendationsPage'

// Director — Dashboard + Pending approvals (Block 9)
import DirectorDashboard    from '@/pages/director/DirectorDashboard'
import DirectorPendingPage  from '@/pages/director/DirectorPendingPage'

// Employee — Document management (Block 4)
import UploadDocumentPage from '@/pages/employee/documents/UploadDocumentPage'
import MyDocumentsPage    from '@/pages/employee/documents/MyDocumentsPage'

// Employee — Task management (Block 5)
import MyTasksPage from '@/pages/employee/tasks/MyTasksPage'

// Performance Notes — HR Admin + Line Manager (FR-12)
import PerformanceNotesPage       from '@/pages/performance/PerformanceNotesPage'
import DevelopmentReviewPage      from '@/pages/performance/DevelopmentReviewPage'

// Employee — Development Reviews (FR-12 employee acknowledgement)
import MyDevelopmentReviewsPage   from '@/pages/employee/development/MyDevelopmentReviewsPage'

// Employee — Performance Feedback (FR-12 employee view + response)
import MyPerformanceFeedbackPage  from '@/pages/employee/performance/MyPerformanceFeedbackPage'

// Notifications — all authenticated roles (FR-09)
import NotificationsPage from '@/pages/notifications/NotificationsPage'

// Settings — all authenticated roles (FR-03)
import ChangePasswordPage from '@/pages/settings/ChangePasswordPage'

// Profile — all authenticated roles
import ProfilePage from '@/pages/profile/ProfilePage'

// ── Mauritius compliance pages (compliance spec Section 3) ────────────────────
// MRA Employee Declaration Form — NEW_EMPLOYEE onboarding track
import TaxDeclarationPage   from '@/pages/employee/TaxDeclarationPage'
// DocuSign-style Contract Signing — NEW_EMPLOYEE onboarding track
import ContractSigningPage  from '@/pages/employee/ContractSigningPage'
// HRDC G1 Training Log — HR Admin panel
import HRDCTrainingPage     from '@/pages/hr/hrdc/HRDCTrainingPage'
// System Config — SYSTEM_ADMIN minimum salary management (Spec s.1.3)
import SystemConfigPage     from '@/pages/admin/SystemConfigPage'
import SalaryBandsPage      from '@/pages/admin/SalaryBandsPage'
// My Training — NEW_EMPLOYEE own training records (Spec s.4.3)
import MyTrainingPage       from '@/pages/employee/training/MyTrainingPage'
// My Profile — NEW_EMPLOYEE self-service profile completion (Spec s.2.3.1, s.4.4)
import MyProfilePage        from '@/pages/employee/profile/MyProfilePage'
import MyConfirmationLetterPage from '@/pages/employee/letter/MyConfirmationLetterPage'
import CompanyLetterSettingsPage from '@/pages/admin/CompanyLetterSettingsPage'

// Root redirect — sends authenticated users to their dashboard
function RootRedirect() {
  const { user, isAuthenticated, loading } = useAuth()

  if (loading) return null

  if (!isAuthenticated) return <Navigate to="/login" replace />

  const routes = {
    HR_ADMIN:     '/hr/dashboard',
    LINE_MANAGER: '/manager/dashboard',
    NEW_EMPLOYEE: '/employee/dashboard',
    SYSTEM_ADMIN: '/admin/dashboard',
    DIRECTOR:     '/director/dashboard',
  }
  return <Navigate to={routes[user?.role] || '/login'} replace />
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <Routes>
          {/* Public */}
          <Route path="/login"            element={<LoginPage />} />
          <Route path="/forgot-password"  element={<ForgotPasswordPage />} />
          <Route path="/reset-password"   element={<ResetPasswordPage />} />
          <Route path="/unauthorized"     element={<UnauthorizedPage />} />

          {/* Root → dashboard redirect */}
          <Route path="/" element={<RootRedirect />} />

          {/* ── HR Administrator ───────────────────────────────────── */}
          <Route element={<ProtectedRoute allowedRoles={['HR_ADMIN']} />}>
            <Route path="/hr/dashboard"            element={<HRDashboard />} />
            <Route path="/hr/employees"            element={<EmployeeListPage />} />
            <Route path="/hr/employees/add"        element={<AddEmployeePage />} />
            {/* Block 8 — department management (lecturer requirement) */}
            <Route path="/hr/departments"          element={<DepartmentManagementPage />} />
            {/* Block 4 — document review */}
            <Route path="/hr/documents"            element={<DocumentReviewPage />} />
            {/* Block 5 — task management */}
            <Route path="/hr/tasks"                element={<TaskManagementPage />} />
            {/* Block 9 — recommendation review queue (3-stage Director approval) */}
            <Route path="/hr/recommendations"      element={<HRRecommendationsPage />} />
            {/* Compliance — HRDC G1 training log and export */}
            <Route path="/hr/hrdc-training"        element={<HRDCTrainingPage />} />
          </Route>

          {/* ── Director ───────────────────────────────────────────── */}
          <Route element={<ProtectedRoute allowedRoles={['DIRECTOR']} />}>
            <Route path="/director/dashboard" element={<DirectorDashboard />} />
            <Route path="/director/pending"   element={<DirectorPendingPage />} />
          </Route>

          {/* Employee profile detail — HR_ADMIN (full edit) + LINE_MANAGER (read-only) */}
          <Route element={<ProtectedRoute allowedRoles={['HR_ADMIN', 'LINE_MANAGER']} />}>
            <Route path="/hr/employees/:id"        element={<EmployeeDetailPage />} />
          </Route>

          {/* Attendance — shared for HR Admin and Line Manager (FR-12) */}
          <Route element={<ProtectedRoute allowedRoles={['HR_ADMIN', 'LINE_MANAGER']} />}>
            <Route path="/manager/attendance"          element={<AttendanceOverviewPage />} />
            <Route path="/attendance/period/:periodId" element={<AttendanceLogPage />} />
          </Route>

          {/* Performance Notes — shared for HR Admin and Line Manager (FR-12) */}
          <Route element={<ProtectedRoute allowedRoles={['HR_ADMIN', 'LINE_MANAGER']} />}>
            <Route path="/performance-notes"   element={<PerformanceNotesPage />} />
            <Route path="/development-reviews" element={<DevelopmentReviewPage />} />
          </Route>

          {/* ── Line Manager ───────────────────────────────────────── */}
          <Route element={<ProtectedRoute allowedRoles={['LINE_MANAGER']} />}>
            <Route path="/manager/dashboard"               element={<ManagerDashboard />} />
            {/* Block 8 — Phase 4: My Team overview + Evaluation form */}
            <Route path="/manager/team"                    element={<MyTeamPage />} />
            <Route path="/manager/evaluations/:checkpointId" element={<EvaluationFormPage />} />
            {/* Phase 4: Evaluations list */}
            <Route path="/manager/evaluations"             element={<ManagerEvaluationsPage />} />
            {/* Phase 3/4 gap: Manager task assignment */}
            <Route path="/manager/tasks"                   element={<ManagerTasksPage />} />
            {/* Block 9 — submitted recommendation tracking + resubmission */}
            <Route path="/manager/recommendations"         element={<ManagerRecommendationsPage />} />
          </Route>

          {/* ── New Employee ───────────────────────────────────────── */}
          <Route element={<ProtectedRoute allowedRoles={['NEW_EMPLOYEE']} />}>
            <Route path="/employee/dashboard"          element={<EmployeeDashboard />} />
            {/* Block 4 — document management */}
            <Route path="/employee/documents"          element={<MyDocumentsPage />} />
            <Route path="/employee/documents/upload"   element={<UploadDocumentPage />} />
            {/* Block 5 — task management */}
            <Route path="/employee/tasks"              element={<MyTasksPage />} />
            {/* Block 8 — Phase 4: Self-assessment */}
            <Route path="/employee/self-assessments"   element={<SelfAssessmentPage />} />
            {/* Compliance — MRA Employee Declaration Form (EDF) */}
            <Route path="/employee/tax-declaration"    element={<TaxDeclarationPage />} />
            {/* Compliance — Contract review and digital signing */}
            <Route path="/employee/contract"           element={<ContractSigningPage />} />
            {/* Spec s.4.3 — employee own training records */}
            <Route path="/employee/training"           element={<MyTrainingPage />} />
            {/* Spec s.2.3.1, s.4.4 — employee self-service profile completion */}
            <Route path="/employee/profile"            element={<MyProfilePage />} />

            <Route path="/employee/confirmation-letter" element={<MyConfirmationLetterPage />} />
            {/* FR-12 — employee reads and acknowledges development reviews */}
            <Route path="/employee/development-reviews" element={<MyDevelopmentReviewsPage />} />
            {/* FR-12 — employee views notes, submits feedback, responds to notes */}
            <Route path="/employee/performance-feedback" element={<MyPerformanceFeedbackPage />} />
          </Route>

          {/* ── System Administrator ───────────────────────────────── */}
          <Route element={<ProtectedRoute allowedRoles={['SYSTEM_ADMIN']} />}>
            <Route path="/admin/dashboard"      element={<AdminDashboard />} />
            <Route path="/admin/criteria"       element={<CriteriaConfigPage />} />
            {/* Block 8 — Phase 4: Audit log */}
            <Route path="/admin/audit-log"      element={<AuditLogPage />} />
            {/* FR-01: User management — view all accounts, activate/deactivate */}
            <Route path="/admin/users"          element={<UserManagementPage />} />
            {/* Spec s.1.3 — minimum salary configuration */}
            <Route path="/admin/system-config"  element={<SystemConfigPage />} />
            {/* Company salary bands and band policy (enforcement off by default) */}
            <Route path="/admin/salary-bands"   element={<SalaryBandsPage />} />

            <Route path="/admin/company-letter"  element={<CompanyLetterSettingsPage />} />
          </Route>

          {/* ── Notifications — all authenticated roles (FR-09) ───────── */}
          <Route
            element={<ProtectedRoute allowedRoles={['HR_ADMIN', 'LINE_MANAGER', 'NEW_EMPLOYEE', 'SYSTEM_ADMIN', 'DIRECTOR']} />}
          >
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>

          {/* ── Settings — all authenticated roles (FR-03) ─────────────── */}
          <Route
            element={<ProtectedRoute allowedRoles={['HR_ADMIN', 'LINE_MANAGER', 'NEW_EMPLOYEE', 'SYSTEM_ADMIN', 'DIRECTOR']} />}
          >
            <Route path="/settings/change-password" element={<ChangePasswordPage />} />
            <Route path="/profile"                  element={<ProfilePage />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
