import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useThemeSync } from '@/hooks/useThemeSync'
import { ProtectedRoute } from '@/routes/ProtectedRoute'
import { PublicOnlyRoute } from '@/routes/PublicOnlyRoute'
import { RequirePermission } from '@/routes/RequirePermission'
import { getRoutePermission } from '@/routes/routePermissions'
import { AuthLayout } from '@/layouts/AuthLayout'
import { DashboardLayout } from '@/layouts/DashboardLayout'
import { PublicExamLayout } from '@/layouts/PublicExamLayout'
import { LoginPage } from '@/pages/auth/LoginPage'
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage'
import { ChangePasswordPage } from '@/pages/auth/ChangePasswordPage'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { PlatformDashboardPage } from '@/pages/platform/PlatformDashboardPage'
import { UniversitiesPage } from '@/pages/platform/UniversitiesPage'
import { SupportSessionsPage } from '@/pages/platform/SupportSessionsPage'
import { StudentsPage } from '@/pages/academic/StudentsPage'
import { StudentDetailPage } from '@/pages/academic/StudentDetailPage'
import { LecturersPage } from '@/pages/academic/LecturersPage'
import { LecturerDetailPage } from '@/pages/academic/LecturerDetailPage'
import { LecturerProfilePage } from '@/pages/lecturer/LecturerProfilePage'
import { EmployeesPage } from '@/pages/academic/EmployeesPage'
import { EmployeeDetailPage } from '@/pages/academic/EmployeeDetailPage'
import { EducationStaffPage } from '@/pages/hr/EducationStaffPage'
import { EducationStaffDetailPage } from '@/pages/hr/EducationStaffDetailPage'
import { StudyProgramsPage } from '@/pages/academic/StudyProgramsPage'
import { StudyProgramDetailPage } from '@/pages/academic/StudyProgramDetailPage'
import { ClassSectionsPage } from '@/pages/academic/ClassSectionsPage'
import { ClassSectionDetailPage } from '@/pages/academic/ClassSectionDetailPage'
import { CurriculumsPage } from '@/pages/academic/CurriculumsPage'
import { CurriculumDetailPage } from '@/pages/academic/CurriculumDetailPage'
import { CoursesPage } from '@/pages/academic/CoursesPage'
import { CourseDetailPage } from '@/pages/academic/CourseDetailPage'
import { KrsPage } from '@/pages/academic/KrsPage'
import { GradesPage } from '@/pages/academic/GradesPage'
import { AttendancePage } from '@/pages/academic/AttendancePage'
import { ExamsPage } from '@/pages/academic/ExamsPage'
import { ExamDetailPage } from '@/pages/academic/ExamDetailPage'
import { ExamRecapPage } from '@/pages/academic/ExamRecapPage'
import { ExamAttemptReportPage } from '@/pages/academic/ExamAttemptReportPage'
import { QuestionBankPage } from '@/pages/academic/QuestionBankPage'
import { ScholarshipsPage } from '@/pages/scholarship/ScholarshipsPage'
import { ScholarshipDetailPage } from '@/pages/scholarship/ScholarshipDetailPage'
import { ThesesPage } from '@/pages/thesis/ThesesPage'
import { ThesisDetailPage } from '@/pages/thesis/ThesisDetailPage'
import { InternshipsPage } from '@/pages/internship/InternshipsPage'
import { InternshipDetailPage } from '@/pages/internship/InternshipDetailPage'
import { BooksPage } from '@/pages/library/BooksPage'
import { BookDetailPage } from '@/pages/library/BookDetailPage'
import { AlumniPage } from '@/pages/alumni/AlumniPage'
import { AlumniDetailPage } from '@/pages/alumni/AlumniDetailPage'
import { AnnouncementsPage } from '@/pages/announcement/AnnouncementsPage'
import { AnnouncementDetailPage } from '@/pages/announcement/AnnouncementDetailPage'
import { ReportsPage } from '@/pages/report/ReportsPage'
import { PortalDashboardPage } from '@/pages/portal/PortalDashboardPage'
import { PortalProfilePage } from '@/pages/portal/PortalProfilePage'
import { PortalKrsPage } from '@/pages/portal/PortalKrsPage'
import { PortalSchedulePage } from '@/pages/portal/PortalSchedulePage'
import { PortalKhsPage } from '@/pages/portal/PortalKhsPage'
import { PortalTranscriptPage } from '@/pages/portal/PortalTranscriptPage'
import { PortalGradesPage } from '@/pages/portal/PortalGradesPage'
import { PortalAttendancePage } from '@/pages/portal/PortalAttendancePage'
import { PortalAssignmentsPage } from '@/pages/portal/PortalAssignmentsPage'
import { PortalAssignmentDetailPage } from '@/pages/portal/PortalAssignmentDetailPage'
import { PortalExamsPage } from '@/pages/portal/PortalExamsPage'
import { PortalExamTakingPage } from '@/pages/portal/PortalExamTakingPage'
import { PortalExamResultPage } from '@/pages/portal/PortalExamResultPage'
import { PortalAcademicPage } from '@/pages/portal/PortalAcademicPage'
import { PortalDocumentsPage } from '@/pages/portal/PortalDocumentsPage'
import { PortalCoursesPage } from '@/pages/portal/PortalCoursesPage'
import { PortalCourseDetailPage } from '@/pages/portal/PortalCourseDetailPage'
import { PortalMaterialsPage } from '@/pages/portal/PortalMaterialsPage'
import { PortalCalendarPage } from '@/pages/portal/PortalCalendarPage'
import { PortalRequestsPage } from '@/pages/portal/PortalRequestsPage'
import { PortalAnnouncementsPage } from '@/pages/portal/PortalAnnouncementsPage'
import { PortalNotificationsPage } from '@/pages/portal/PortalNotificationsPage'
import { PortalSettingsPage } from '@/pages/portal/PortalSettingsPage'
import { ExamAccessPage } from '@/pages/exam-public/ExamAccessPage'
import { ExamPublicAttemptPage } from '@/pages/exam-public/ExamPublicAttemptPage'
import { ExamPublicResultPage } from '@/pages/exam-public/ExamPublicResultPage'
import { useIsSuperAdmin } from '@/hooks/useIsSuperAdmin'
import { useIsStudent } from '@/hooks/useIsStudent'
import { useTenantStore } from '@/stores/tenantStore'
import { RolesPage } from '@/pages/settings/RolesPage'
import { PermissionsPage } from '@/pages/settings/PermissionsPage'
import { UserRolesPage } from '@/pages/settings/UserRolesPage'
import { SystemSettingsPage } from '@/pages/settings/SystemSettingsPage'
import { FeatureFlagsPage } from '@/pages/settings/FeatureFlagsPage'
import { NotificationsPage } from '@/pages/settings/NotificationsPage'
import { AuditLogPage } from '@/pages/settings/AuditLogPage'
import { SecuritySessionsPage } from '@/pages/settings/SecuritySessionsPage'
import { ApprovalRequestsPage } from '@/pages/approvals/ApprovalRequestsPage'
import { ApprovalRequestDetailPage } from '@/pages/approvals/ApprovalRequestDetailPage'
import { ApprovalWorkflowsPage } from '@/pages/approvals/ApprovalWorkflowsPage'
import { ROUTES } from '@/constants/routes'
import { LANDING_ROUTE_PATTERNS } from '@/landing/paths'
import { pmbPublicRoutes } from '@/pmb/PmbRoutes'
import { PMB_ADMIN_ROUTES } from '@/pmb/AdminRoutes'
import { KEU_ROUTES } from '@/keu/AdminRoutes'
import { INTEGRASI_ROUTES } from '@/integrasi/AdminRoutes'
import { CampusMapAdminRoute } from '@/campus-map/routes'

// Civitas One redesign (UI-only, mock data) — its own chunk, outside auth.
const OneApp = lazy(() => import('@/one/OneApp'))
// Civitas One Atma public landing page (UI-only, mock data) — its own chunk, outside auth.
const LandingApp = lazy(() => import('@/landing/LandingApp'))

/**
 * Satu tabel tunggal path -> halaman, dipakai sebagai daftar Route DAN
 * sebagai artefak audit siapa-boleh-akses-apa (lihat routes/routePermissions.ts
 * untuk permission tiap path — diturunkan dari constants/nav.ts, bukan
 * diduplikasi di sini). `/persetujuan(/:id)` dan rute tanpa permission
 * (Dashboard, Keamanan/self-service, placeholder tanpa data nyata) memang
 * sengaja tidak muncul di routePermissions — terbuka untuk semua yang login.
 */
const APP_ROUTES: Array<{ path: string; element: ReactNode }> = [
  { path: ROUTES.dashboard, element: <DashboardRoute /> },

  ...PMB_ADMIN_ROUTES,
  // Modul KEU: admin /keuangan/* (tagihan & pembayaran memakai path lama) + portal /portal/keuangan
  ...KEU_ROUTES,
  // Integration Center: /integrasi/* (PDDikti/Neo Feeder, SISTER, registri provider nasional)
  ...INTEGRASI_ROUTES,

  { path: ROUTES.platform.universities, element: <UniversitiesPage /> },
  { path: ROUTES.platform.security, element: <SupportSessionsPage /> },

  { path: ROUTES.mahasiswa, element: <StudentsPage /> },
  { path: ROUTES.mahasiswaDetail, element: <StudentDetailPage /> },
  { path: ROUTES.dosen, element: <LecturersPage /> },
  { path: ROUTES.dosenDetail, element: <LecturerDetailPage /> },
  { path: ROUTES.profilDosen, element: <LecturerProfilePage /> },
  { path: ROUTES.pegawai, element: <EmployeesPage /> },
  { path: ROUTES.pegawaiDetail, element: <EmployeeDetailPage /> },
  { path: ROUTES.sdm.tendik, element: <EducationStaffPage /> },
  { path: ROUTES.sdm.tendikDetail, element: <EducationStaffDetailPage /> },
  { path: ROUTES.akademik.programStudi, element: <StudyProgramsPage /> },
  { path: ROUTES.akademik.programStudiDetail, element: <StudyProgramDetailPage /> },
  { path: ROUTES.akademik.kelasJadwal, element: <ClassSectionsPage /> },
  { path: ROUTES.akademik.kelasJadwalDetail, element: <ClassSectionDetailPage /> },
  { path: ROUTES.akademik.kurikulum, element: <CurriculumsPage /> },
  { path: ROUTES.akademik.kurikulumDetail, element: <CurriculumDetailPage /> },
  { path: ROUTES.akademik.mataKuliah, element: <CoursesPage /> },
  { path: ROUTES.akademik.mataKuliahDetail, element: <CourseDetailPage /> },
  { path: ROUTES.akademik.krs, element: <KrsPage /> },
  { path: ROUTES.akademik.absensi, element: <AttendancePage /> },
  { path: ROUTES.akademik.penilaian, element: <GradesPage /> },
  { path: ROUTES.akademik.ujian, element: <ExamsPage /> },
  { path: ROUTES.akademik.ujianDetail, element: <ExamDetailPage /> },
  { path: ROUTES.akademik.ujianRekap, element: <ExamRecapPage /> },
  { path: ROUTES.akademik.ujianLaporan, element: <ExamAttemptReportPage /> },
  { path: ROUTES.akademik.bankSoal, element: <QuestionBankPage /> },

  { path: ROUTES.pengaturan.roles, element: <RolesPage /> },
  { path: ROUTES.pengaturan.permissions, element: <PermissionsPage /> },
  { path: ROUTES.pengaturan.userRoles, element: <UserRolesPage /> },
  { path: ROUTES.pengaturan.systemSettings, element: <SystemSettingsPage /> },
  { path: ROUTES.pengaturan.featureFlags, element: <FeatureFlagsPage /> },
  { path: ROUTES.pengaturan.notifications, element: <NotificationsPage /> },
  { path: ROUTES.pengaturan.auditLog, element: <AuditLogPage /> },
  { path: ROUTES.pengaturan.security, element: <SecuritySessionsPage /> },

  { path: ROUTES.persetujuanWorkflow, element: <ApprovalWorkflowsPage /> },
  { path: ROUTES.persetujuanDetail, element: <ApprovalRequestDetailPage /> },
  { path: ROUTES.persetujuan, element: <ApprovalRequestsPage /> },

  { path: ROUTES.keuangan.beasiswa, element: <ScholarshipsPage /> },
  { path: ROUTES.keuangan.beasiswaDetail, element: <ScholarshipDetailPage /> },
  { path: ROUTES.skripsi, element: <ThesesPage /> },
  { path: ROUTES.skripsiDetail, element: <ThesisDetailPage /> },
  { path: ROUTES.magangMbkm, element: <InternshipsPage /> },
  { path: ROUTES.magangMbkmDetail, element: <InternshipDetailPage /> },
  { path: ROUTES.perpustakaan, element: <BooksPage /> },
  { path: ROUTES.perpustakaanDetail, element: <BookDetailPage /> },
  { path: ROUTES.alumni, element: <AlumniPage /> },
  { path: ROUTES.alumniDetail, element: <AlumniDetailPage /> },
  { path: ROUTES.pengumuman, element: <AnnouncementsPage /> },
  { path: ROUTES.pengumumanDetail, element: <AnnouncementDetailPage /> },
  { path: ROUTES.laporan, element: <ReportsPage /> },
  // Alat kelola 3D Campus Map (permission: routePermissions). Petanya sendiri, /peta-kampus,
  // publik — terdaftar lewat LANDING_ROUTE_PATTERNS di bawah, bukan di sini.
  { path: ROUTES.petaKampusKelola, element: <CampusMapAdminRoute /> },

  { path: ROUTES.portal.profil, element: <PortalProfilePage /> },
  { path: ROUTES.portal.akademik, element: <PortalAcademicPage /> },
  { path: ROUTES.portal.krs, element: <PortalKrsPage /> },
  { path: ROUTES.portal.jadwal, element: <PortalSchedulePage /> },
  { path: ROUTES.portal.khs, element: <PortalKhsPage /> },
  { path: ROUTES.portal.transkrip, element: <PortalTranscriptPage /> },
  { path: ROUTES.portal.nilai, element: <PortalGradesPage /> },
  { path: ROUTES.portal.absensi, element: <PortalAttendancePage /> },
  { path: ROUTES.portal.dokumen, element: <PortalDocumentsPage /> },
  { path: ROUTES.portal.mataKuliah, element: <PortalCoursesPage /> },
  { path: ROUTES.portal.mataKuliahDetail, element: <PortalCourseDetailPage /> },
  { path: ROUTES.portal.materi, element: <PortalMaterialsPage /> },
  { path: ROUTES.portal.tugas, element: <PortalAssignmentsPage /> },
  { path: ROUTES.portal.tugasDetail, element: <PortalAssignmentDetailPage /> },
  { path: ROUTES.portal.ujian, element: <PortalExamsPage /> },
  { path: ROUTES.portal.ujianHasil, element: <PortalExamResultPage /> },
  { path: ROUTES.portal.kalender, element: <PortalCalendarPage /> },
  { path: ROUTES.portal.pengajuan, element: <PortalRequestsPage /> },
  { path: ROUTES.portal.pengumuman, element: <PortalAnnouncementsPage /> },
  { path: ROUTES.portal.notifikasi, element: <PortalNotificationsPage /> },
  { path: ROUTES.portal.pengaturan, element: <PortalSettingsPage /> },
]

/**
 * Super Admin tanpa universitas dipilih lihat Dashboard Platform (statistik
 * lintas-universitas); begitu memilih universitas lewat Tenant Switcher
 * (sama seperti Sidebar menyisipkan menu bisnis tenant), atau untuk
 * pengguna tenant biasa, tampilkan Dashboard operasional dengan data
 * universitas yang aktif — lihat docs/RANCANGAN-SUPER-ADMIN.md §1-2.
 */
function DashboardRoute() {
  const isSuperAdmin = useIsSuperAdmin()
  const isStudent = useIsStudent()
  const tenantSelected = useTenantStore((state) => state.selectedUniversity !== null)

  if (isSuperAdmin && !tenantSelected) return <PlatformDashboardPage />
  if (isStudent) return <PortalDashboardPage />
  return <DashboardPage />
}

function App() {
  useThemeSync()

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicOnlyRoute />}>
          <Route element={<AuthLayout />}>
            <Route path={ROUTES.login} element={<LoginPage />} />
            <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
            <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute />}>
          {/* Di luar DashboardLayout dengan sengaja — dipakai sebelum akun
              dianggap "siap" masuk ke dashboard (password default) sehingga
              tidak menampilkan sidebar/menu yang belum relevan. */}
          <Route element={<AuthLayout />}>
            <Route path={ROUTES.changePassword} element={<ChangePasswordPage />} />
          </Route>

          {/* Di luar DashboardLayout dengan sengaja — halaman pengerjaan ujian
              tampil satu layar penuh tanpa sidebar/header, lihat komentar di
              PortalExamTakingPage. */}
          <Route
            path={ROUTES.portal.ujianKerjakan}
            element={
              <RequirePermission permission={getRoutePermission(ROUTES.portal.ujianKerjakan)}>
                <PortalExamTakingPage />
              </RequirePermission>
            }
          />

          <Route element={<DashboardLayout />}>
            {APP_ROUTES.map((route) => (
              <Route
                key={route.path}
                path={route.path}
                element={<RequirePermission permission={getRoutePermission(route.path)}>{route.element}</RequirePermission>}
              />
            ))}
          </Route>
        </Route>

        {/* Genuinely public — di luar PublicOnlyRoute maupun ProtectedRoute,
            tidak seperti PortalExamTakingPage di atas (yang tetap butuh
            login). Diakses lewat link/QR ujian, mahasiswa cukup input NIM. */}
        <Route element={<PublicExamLayout />}>
          <Route path={ROUTES.examPublic.access} element={<ExamAccessPage />} />
          <Route path={ROUTES.examPublic.attempt} element={<ExamPublicAttemptPage />} />
          <Route path={ROUTES.examPublic.result} element={<ExamPublicResultPage />} />
        </Route>

        {/* PMB: website publik, autentikasi & portal pendaftar — sesi pendaftar
            terpisah dari sesi staf, sehingga di luar ProtectedRoute. */}
        {pmbPublicRoutes()}

        <Route
          path="/one/*"
          element={
            <Suspense fallback={null}>
              <OneApp />
            </Suspense>
          }
        />

        {/* Public landing pages (home, Student Life Journey, student-affairs
            directories and their detail pages, legal pages, 3D Campus Map at
            /peta-kampus — its admin tool /peta-kampus/kelola stays in
            APP_ROUTES above). Signed-in users
            reach the app from its "Buka Dashboard" button (previously `/`
            redirected straight to the dashboard). */}
        {LANDING_ROUTE_PATTERNS.map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <Suspense fallback={null}>
                <LandingApp />
              </Suspense>
            }
          />
        ))}
        <Route path="*" element={<Navigate to={ROUTES.dashboard} replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
