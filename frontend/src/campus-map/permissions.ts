import { useAuthStore } from '@/stores/authStore'

/**
 * Hak kelola 3D Campus Map. Memakai permission yang SUDAH ada di backend
 * (dimiliki university_owner; super_admin lewat Tenant Switcher) — tidak
 * membuat slug baru. Peta itu sendiri publik (/peta-kampus, tanpa login);
 * hanya alat kelolanya (/peta-kampus/kelola) yang butuh permission ini.
 *
 * Bila CRUD peta dipindah ke backend, ganti dengan slug khusus
 * (`campus_maps.update`, dst. — lihat docs/campus-map/RANCANGAN-BACKEND.md).
 */
export const CAMPUS_MAP_ADMIN_PERMISSION = 'tenant_profile.update'

/**
 * Apakah pengguna boleh membuka alat kelola peta. Selektor boolean, bukan
 * usePermission(): selectPermissions mengembalikan `[]` baru setiap kali saat
 * tidak ada sesi, dan zustand 5 menganggapnya snapshot yang berubah terus
 * (render tanpa henti) — di halaman publik pengunjung memang tidak punya sesi.
 */
export function useCanManageCampusMap(): boolean {
  return useAuthStore((state) => state.session?.user.permissions.includes(CAMPUS_MAP_ADMIN_PERMISSION) ?? false)
}
