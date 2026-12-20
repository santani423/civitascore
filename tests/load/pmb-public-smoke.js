/*
 * Uji beban ringan halaman publik PMB (k6) — HANYA UNTUK STAGING.
 *
 * Belum pernah dijalankan: menunggu lingkungan staging + jadwal. Jangan arahkan
 * ke production tanpa persetujuan tertulis & jadwal (lihat
 * docs/PMB-PRODUCTION-READINESS.md §Uji beban). Skrip menolak host yang tidak
 * diizinkan lewat PMB_LOAD_ALLOWED_HOST.
 *
 *   k6 run -e BASE_URL=https://staging.example.ac.id -e PMB_LOAD_ALLOWED_HOST=staging.example.ac.id \
 *          -e UNIVERSITY_CODE=UAJ tests/load/pmb-public-smoke.js
 *
 * Catatan: throttle `pmb-public` membatasi per IP; dari satu mesin uji, 429
 * adalah perilaku yang benar — naikkan batas di staging atau gunakan beberapa
 * generator beban bila ingin mengukur kapasitas, bukan pembatas laju.
 */
import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE = __ENV.BASE_URL
const ALLOWED = __ENV.PMB_LOAD_ALLOWED_HOST
const CODE = __ENV.UNIVERSITY_CODE

if (!BASE || !ALLOWED || !CODE || new URL(BASE).host !== ALLOWED) {
  throw new Error('BASE_URL, PMB_LOAD_ALLOWED_HOST (harus sama dengan host BASE_URL) dan UNIVERSITY_CODE wajib diisi.')
}

export const options = {
  scenarios: {
    publik: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '1m', target: 20 }, { duration: '3m', target: 50 }, { duration: '1m', target: 0 }] },
  },
  thresholds: {
    // Target awal; sesuaikan setelah baseline staging diukur.
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:page}': ['p(95)<800'],
  },
}

const headers = { 'X-University-Code': CODE, Accept: 'application/json' }
const paths = ['site', 'periods/active', 'open-wave-paths', 'programs', 'paths', 'fees', 'contents']

export default function () {
  for (const p of paths) {
    const res = http.get(`${BASE}/api/v1/pmb/public/${p}`, { headers, tags: { kind: 'page', endpoint: p } })
    check(res, { [`${p} 200`]: (r) => r.status === 200 })
  }
  sleep(1)
}
