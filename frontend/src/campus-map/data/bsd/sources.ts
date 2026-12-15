import type { SourceRef } from '../../types'

/**
 * Register sumber — ID S01–S09 sama dengan
 * docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack/references/source_register.csv
 * supaya setiap angka di peta bisa ditelusuri ke paket referensi.
 */
export const BSD_SOURCES: SourceRef[] = [
  {
    id: 'S01',
    title: 'Atma Jaya Sustainability Report 2024',
    url: 'https://id.scribd.com/document/997714708/Atmajaya-Sustainability-Report-2024',
    date: '2024',
    reliability:
      'Laporan institusi. Angka dikutip dari ringkasan paket referensi modeling (mirror Scribd); dokumen resmi beresolusi asli belum diperoleh.',
  },
  {
    id: 'S02',
    title: 'Unika Atma Jaya — Kampus BSD (halaman resmi)',
    url: 'https://www.atmajaya.ac.id/id/pages/bsd_ref/',
    accessed: '2026-12-13',
    reliability: 'Halaman resmi universitas.',
  },
  {
    id: 'S03',
    title: 'Unika Atma Jaya — Dormitory (halaman resmi)',
    url: 'https://www.atmajaya.ac.id/id/pages/narasi-dormitory/',
    accessed: '2026-12-13',
    reliability: 'Halaman resmi universitas.',
  },
  {
    id: 'S04',
    title: 'Unika Atma Jaya — Lokasi Hot Spot Kampus BSD',
    url: 'https://www.atmajaya.ac.id/id/pages/6215-lokasi-wifi-bsd/',
    date: '2020-01-21',
    accessed: '2026-12-13',
    reliability:
      'Halaman resmi, daftar lokasi hotspot Wi-Fi per lantai (2020). Bukan denah arsitektur dan bukan daftar ruangan lengkap; dapat sudah berubah.',
  },
  {
    id: 'S05',
    title: 'OpenStreetMap — Kampus 3 BSD (way 562002610) dan fitur di dalamnya',
    url: 'https://www.openstreetmap.org/way/562002610',
    accessed: '2026-12-13',
    reliability:
      'Data peta kolaboratif hasil tracing citra/observasi relawan. Footprint dan posisi relatif, bukan survei ukur atau site plan resmi.',
    license: '© OpenStreetMap contributors, ODbL 1.0',
  },
  {
    id: 'S09',
    title: 'Unika Atma Jaya — Kehidupan Mahasiswa (halaman resmi)',
    url: 'https://www.atmajaya.ac.id/id/pages/life_at_atma_ref/',
    accessed: '2026-12-13',
    reliability: 'Halaman resmi universitas. Jumlah lantai asrama (4) berbeda dengan laporan 2024 (3).',
  },
  {
    id: 'PACK',
    title: 'Atma Jaya BSD 3D Modeling Reference Pack v1.0 (13 Des 2026)',
    url: undefined,
    date: '2026-12-13',
    reliability: 'Paket referensi internal (docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack): ringkasan sumber, konflik data, dan aturan akurasi.',
  },
  {
    id: 'CALC',
    title: 'Perhitungan dari geometri OpenStreetMap',
    reliability: 'Luas dihitung dari poligon OSM setelah diproyeksikan ke meter lokal; mewarisi ketelitian tracing OSM.',
  },
]
