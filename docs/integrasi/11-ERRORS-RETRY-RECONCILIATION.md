# 11 — Galat, Retry & Rekonsiliasi

## 1. Pemetaan galat

| Kode galat | Sumber umum | Retry otomatis | Status record | Status koneksi |
|---|---|---|---|---|
| `AUTH_FAILED` | HTTP 401/403, GetToken ditolak | Tidak | FAILED_AUTH | AUTH_FAILED |
| `TOKEN_EXPIRED` | Token ditolak (sudah dicoba ulang satu kali) | Ya | RETRY_WAIT | AUTH_FAILED |
| `NETWORK` | Gagal koneksi | Ya | RETRY_WAIT | NETWORK_ERROR |
| `TIMEOUT` | Melebihi timeout (cURL 28) | Ya | RETRY_WAIT | NETWORK_ERROR |
| `RATE_LIMITED` | HTTP 429 / limit lokal | Ya | RETRY_WAIT | — |
| `PROVIDER_UNAVAILABLE` | HTTP 5xx | Ya | RETRY_WAIT | NETWORK_ERROR |
| `PROVIDER_REJECTED` | HTTP 3xx/4xx lain, `error_code` ≠ 0 | Tidak | REJECTED | — |
| `VALIDATION` | Validasi lokal | Tidak | FAILED_VALIDATION | — |
| `VERSION_MISMATCH` | Respons non-JSON / bentuk respons berubah / token tidak ditemukan | Tidak | FAILED_VALIDATION | HEALTH_UNKNOWN |
| `CONFLICT` | HTTP 409 / konflik data | Tidak | CONFLICT | — |
| `UNSUPPORTED_OPERATION` | Operasi tidak didukung adapter | Tidak | NEEDS_MANUAL_REVIEW | — |
| `NOT_CONFIGURED` | URL/kredensial/akses belum lengkap | Tidak | NEEDS_MANUAL_REVIEW | NOT_CONFIGURED |
| `UNKNOWN` | Lainnya | Tidak | NEEDS_MANUAL_REVIEW | HEALTH_UNKNOWN |

Pesan galat disanitasi (`LogSanitizer::scrubString`) sebelum disimpan atau ditampilkan.

## 2. Retry & backoff

- `retry_max_attempts` per provider (default 5). `retry_backoff_seconds` default `[60, 300, 900, 3600, 3600]`.
- Percobaan dihitung saat klaim atomik (SENT). Provider dinonaktifkan → RETRY_WAIT +15 menit **tanpa** menghitung percobaan.
- Percobaan habis → **NEEDS_MANUAL_REVIEW** (dead letter).
- **Kirim ulang manual** (`POST records/{id}/retry`, alasan wajib, tercatat di audit): untuk RETRY_WAIT, FAILED_AUTH, NEEDS_MANUAL_REVIEW, REJECTED. Payload dihitung ulang dari data kampus terkini.

## 3. Idempotensi & deduplikasi

- Kunci idempotensi = SHA-256 dari provider + environment + operasi provider + entitas internal + ID internal + hash payload (`MappingService::idempotencyKey`). Hash payload tidak bergantung urutan kolom.
- Record dengan kunci yang sama yang masih diproses → CANCELLED (DUPLICATE).
- Payload identik dengan yang sudah SYNCED → CANCELLED (UNCHANGED), tidak dikirim ulang.
- **Klaim atomik**: hanya satu worker yang dapat mengubah status ke SENT. Memproses record yang sama dua kali tidak memanggil provider dua kali.
- **Lease 10 menit**: record SENT yang lease-nya habis (worker crash) → NEEDS_MANUAL_REVIEW dan **tidak dikirim ulang otomatis**, karena provider mungkin sudah menerimanya. Periksa di provider sebelum mengirim ulang.

## 4. Rekonsiliasi

`ReconciliationService` (harian 02:30, atau tombol **Jalankan** di halaman Rekonsiliasi):

1. Untuk setiap referensi eksternal aktif/stale, payload dihitung ulang dari data kampus memakai mapping aktif.
2. Hash sama → `active` (atau dipulihkan dari stale). Hash berbeda atau data kampus hilang → `stale`, dengan catatan.
3. Menghitung record ACCEPTED tanpa ID (belum terverifikasi), NEEDS_MANUAL_REVIEW, gagal, dan RETRY_WAIT.
4. Hasil disimpan di pengaturan provider (`last_reconciliation`) dan dicatat di audit.

**Rekonsiliasi tidak mengubah data kampus maupun data provider.** Verifikasi di sisi provider (`remote_verification`) belum dilakukan (`not_performed`), karena memerlukan operasi baca yang terverifikasi untuk tiap entitas. Ini pengembangan fase berikutnya.

## 5. Penanganan per kasus

| Kasus | Tindakan |
|---|---|
| FAILED_AUTH | Periksa kredensial (rotasi bila perlu), uji koneksi, lalu kirim ulang |
| REJECTED | Baca pesan provider di detail record, perbaiki data di modul asal, buat batch baru atau kirim ulang |
| CONFLICT (insert) | Data sudah ada di provider dengan isi lama. Gunakan mapping update (bila tersedia) atau koreksi lewat operator Neo Feeder sesuai kebijakan sumber kebenaran. |
| ACCEPTED tanpa ID | Verifikasi manual di provider. Jangan tandai SYNCED. |
| NEEDS_MANUAL_REVIEW (lease habis) | Cek di provider apakah data sudah masuk sebelum mengirim ulang |
| Referensi *stale* | Data kampus berubah setelah tersinkron. Tentukan apakah perubahan perlu dilaporkan, lalu buat batch update. |
