/**
 * Parameter URL halaman peta (tautan yang bisa dibagikan), mis.
 * `/peta-kampus?lokasi-kampus=bsd&lokasi=building-a&lantai=a-l7&ruang=...`.
 *
 * Kampus memakai `lokasi-kampus`, bukan `kampus`: `?kampus=KODE` sudah dipakai
 * konteks universitas publik (pmb/lib/tenant.ts, disimpan ke localStorage) dan
 * di halaman peta pun tetap berarti universitas.
 */
export const MAP_URL_PARAMS = {
  campus: 'lokasi-kampus',
  place: 'lokasi',
  floor: 'lantai',
  room: 'ruang',
} as const
