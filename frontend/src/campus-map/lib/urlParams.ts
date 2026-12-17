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
  /** Mode lantai berdenah: `potongan` | `interior` (tanpa parameter = tampilan gedung). */
  view: 'tampilan',
} as const

/** Nilai URL ↔ mode store (DetailMode). */
export const VIEW_PARAM_VALUES = { cutaway: 'potongan', interior: 'interior' } as const
