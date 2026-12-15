import { lazy, Suspense } from 'react'

// Halaman peta publik (/peta-kampus) dimuat oleh src/landing/pages/CampusMapPage.tsx (layout Visitor).
const CampusMapAdminPage = lazy(() => import('./pages/CampusMapAdminPage').then((module) => ({ default: module.CampusMapAdminPage })))

/**
 * Elemen rute `/peta-kampus/kelola` — alat kelola peta, di APP_ROUTES (ProtectedRoute +
 * DashboardLayout). Dijaga RequirePermission (routePermissions → CAMPUS_MAP_ADMIN_PERMISSION);
 * tombolnya juga hanya tampil untuk pengguna dengan permission itu.
 */
export function CampusMapAdminRoute() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-secondary">Memuat...</p>}>
      <CampusMapAdminPage />
    </Suspense>
  )
}
