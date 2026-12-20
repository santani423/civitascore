# 04 — Kredensial & Keamanan

## 1. Pemisahan kredensial

| Jenis | Dipakai untuk | Disimpan di |
|---|---|---|
| Token/API Key internal One Atma (Sanctum) | Hanya API internal One Atma (`/api/v1/*`) | `personal_access_tokens` |
| Kredensial provider (Neo Feeder, SISTER, mock) | Hanya panggilan backend ke provider tersebut | `integration_credentials` (terenkripsi) |

`CredentialVault` **menolak** nilai yang tampak seperti token Sanctum One Atma: format `<id>|<acak 40+>` setelah prefiks token dibuang, atau hash-nya terdaftar di `personal_access_tokens`. Kredensial internal tidak dapat dipakai sebagai kredensial PDDikti/SISTER.

## 2. Kontrol yang diterapkan

| Kontrol | Implementasi |
|---|---|
| Enkripsi rahasia | `secret_payload` cast `encrypted:array`, `access_token` cast `encrypted` (APP_KEY). Keduanya `$hidden`, jadi tidak pernah ikut serialisasi JSON atau jejak AuditLog. |
| Masking | Hanya `masked_hint` yang dikirim ke frontend. Username: 2 karakter pertama + `****`. Kolom lain: `••••` + 2 karakter terakhir bila panjangnya ≥ 12. |
| Rotasi | Menyimpan kredensial baru menaikkan `version`. Kredensial aktif sebelumnya menjadi `rotated` dan rahasianya dihapus. |
| Pencabutan | `POST credentials/{id}/revoke` dengan alasan wajib: rahasia & token dihapus, status `revoked`. |
| Kedaluwarsa | `expires_at` opsional. Kredensial kedaluwarsa tidak dipakai. |
| Siklus token | `TokenManager` menyimpan token terenkripsi dengan margin 120 detik. TTL dari pengaturan provider → katalog (SISTER 60 menit) → default 30 menit. Token dibuang saat provider menolak, lalu diminta ulang satu kali. |
| Backend-only | Frontend tidak pernah menerima rahasia/token. Respons API kredensial hanya berisi metadata tersamar. |
| Validasi input | Hanya jenis & kolom kredensial yang diizinkan katalog provider. Kolom asing/kosong ditolak. Panjang maks. 2000. Provider sandbox-only menolak kredensial production. |
| Least privilege & RBAC | Permission terpisah (§3). Kredensial hanya untuk `integration_administrator`. |
| Audit | Penyimpanan, rotasi, pencabutan, perubahan konfigurasi, uji koneksi, aktivasi mapping, dan persetujuan dicatat di `integration_audit_events` dan `AuditLogService`, tanpa nilai rahasia. |
| TLS | `HttpTransport` mewajibkan `https://`. `http://` hanya diizinkan bila katalog provider mengizinkan (Neo Feeder di jaringan kampus) **dan** host privat/localhost/satu label/terdaftar di `settings.private_hosts`. URL yang memuat kredensial (`user@host`) ditolak. |
| Tanpa redirect | Redirect tidak diikuti, sehingga token tidak bocor ke host lain. |
| Rate limiting | Per provider (`rate_limit_per_minute`, default 60) + throttle per endpoint (uji koneksi, simpan kredensial, tarik referensi, batch, retry, rekonsiliasi). |
| Timeout | `timeout_seconds` (default 20, 3–120) + connect timeout. |
| Sanitasi log | `LogSanitizer`: kunci yang mengandung password/secret/token/api_key/authorization/id_pengguna/client_secret/private_key/cookie → `[REDACTED]`. Kunci PII (NIK, NISN, nama ibu kandung, email, HP, alamat, tanggal lahir, kode pos, dll.) disamarkan. Pola `Bearer …`, JWT, dan `password=…` di teks galat dihapus. String dipotong 500 karakter, kedalaman maks. 6. |
| Masking PII di UI | Payload record & pratinjau disamarkan sesuai kelas privasi mapping: `sensitive` → `[DISAMARKAN]`, `personal` → sebagian. |
| Galat aman | Respons API tidak memuat stack trace atau payload mentah provider; hanya kode galat & pesan tersanitasi. |
| Correlation ID | Header `X-Correlation-ID` pada setiap panggilan provider, disimpan di batch/record/log untuk penelusuran. |
| Pemantauan galat | Status koneksi (AUTH_FAILED, NETWORK_ERROR, SYNC_ERROR), dashboard galat, log panggilan, health check harian. Galat pencatatan log dilaporkan lewat `report()` dan tidak menghentikan proses. |

## 3. Permission & role

| Permission | Fungsi |
|---|---|
| `integration_providers.read` / `.update` | Lihat / ubah konfigurasi, enable/disable, uji koneksi |
| `integration_credentials.read` / `.create` / `.update` / `.delete` | Lihat metadata tersamar / simpan / rotasi / cabut |
| `integration_mappings.read` / `.create` / `.update` / `.approve` | Mapping Center; `approve` = mengaktifkan versi |
| `integration_sync.read` / `.create` / `.update` / `.approve` | Lihat / buat batch / retry & rekonsiliasi / setujui |
| `integration_audit.read` | Jejak audit |

| Role | Permission |
|---|---|
| **Integration Admin** (`integration_administrator`, role baru) | Semua |
| `university_owner` | read + `sync.approve` + `audit.read` |
| `university_administrator` | read + `audit.read` |
| `academic_administrator`, `hr_administrator` | read + `sync.create` |
| `auditor` | read + `audit.read` |

Pemisahan tugas: pembuat batch tidak dapat menyetujui batch-nya sendiri walau memiliki `sync.approve` (`MAKER_CHECKER`, 409).

## 4. Larangan (ditegakkan oleh kode dan test)

- Secret utuh tidak pernah tampil di frontend. Test `CredentialSecurityTest` memeriksa bahwa respons API, log, dan audit tidak memuat rahasia.
- Tidak ada kredensial plaintext di database atau Git. Test memakai nilai palsu (`INT_FAKE_PASSWORD`, `INT_FAKE_MOCK_KEY`).
- Token tidak masuk log.
- Kredensial production tidak pernah dipakai test otomatis. Semua panggilan HTTP di test di-fake (`Http::fake`) dan `Http::preventStrayRequests` mencegah panggilan keluar.
- Kredensial personal tidak boleh dipakai tanpa izin lembaga (pernyataan di UI kredensial dan prosedur [15-ACCESS-REQUEST-CHECKLIST](15-ACCESS-REQUEST-CHECKLIST.md)).

## 5. Rekomendasi operasional

1. Simpan APP_KEY production di secret manager. Rotasi APP_KEY mengharuskan kredensial integrasi disimpan ulang.
2. Batasi akses jaringan port Neo Feeder hanya dari server One Atma.
3. Tinjau audit kredensial setiap bulan. Cabut kredensial saat pergantian personel.
4. Satu akun web service per lingkungan. Jangan berbagi akun operator manusia.
