import type { CampusDescriptor, CampusMapData } from '../types'

interface LocalCampus extends CampusDescriptor {
  load: () => Promise<CampusMapData>
}

/**
 * Peta kampus per universitas untuk mode `local`.
 *
 * Kunci = kolom `universities.code` (dibandingkan tanpa membedakan huruf
 * besar/kecil). Universitas yang TIDAK terdaftar di sini tidak mendapat peta
 * apa pun — sengaja tidak ada kampus bawaan, supaya tenant lain tidak pernah
 * melihat peta Atma Jaya karena konfigurasi default.
 *
 * Satu universitas boleh punya beberapa kampus; tambahkan entri baru hanya
 * bila datanya sudah dikurasi (lihat README modul).
 */
const LOCAL_CAMPUSES: Record<string, LocalCampus[]> = {
  // Universitas Katolik Indonesia Atma Jaya (kode UAJ di DemoUniversitiesSeeder & seeder Atma Jaya lainnya).
  UAJ: [
    {
      id: 'bsd',
      name: 'Kampus 3 BSD',
      universityCode: 'UAJ',
      manifestPath: 'models/campus/uaj/bsd/manifest.json',
      load: () => import('./bsd').then((module) => module.loadBsdCampus()),
    },
  ],
}

export function normalizeUniversityCode(code: string): string {
  return code.trim().toUpperCase()
}

export function localCampusesFor(universityCode: string): LocalCampus[] {
  return LOCAL_CAMPUSES[normalizeUniversityCode(universityCode)] ?? []
}
