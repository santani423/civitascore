# Integrasi Sistem Pendidikan Nasional — One Atma

Dokumentasi fondasi integrasi One Atma (CivitasOne) Universitas Katolik Indonesia Atma Jaya dengan sistem nasional: PDDikti/Neo Feeder, SISTER, dan registri provider lain (SINTA, SNPMB, SIMKATMAWA, KIP Kuliah, BAN-PT, LAM, LLDIKTI, SIVIL/PISN, Dukcapil).

**Tanggal verifikasi terakhir:** 20 Desember 2026
**Kode:** `app/Modules/Integration` (backend) · `frontend/src/integrasi` (Integration Center)

## Status saat ini

| Provider | Status akses | Adapter | Status uji |
|---|---|---|---|
| Mock Provider (simulasi internal) | ACCESS_GRANTED (internal) | `MockProviderAdapter` | **MOCK TESTED** |
| PDDikti — Neo Feeder Web Service | ACCESS_PENDING | `NeoFeederAdapter` | **MOCK TESTED** (HTTP palsu sesuai dokumentasi) · **BLOCKED: ACCESS REQUIRED** untuk sandbox/production |
| SISTER Cloud API | ACCESS_PENDING | `SisterAdapter` | **MOCK TESTED** (HTTP palsu) · **BLOCKED: ACCESS REQUIRED** |
| PDDikti API lintas instansi | RESEARCH_REQUIRED | — | Tidak ada adapter |
| SINTA, SNPMB, LAM, Dukcapil | RESEARCH_REQUIRED | — | Tidak ada adapter |
| SIMKATMAWA, KIP Kuliah, BAN-PT (SAPTO), SIVIL/PISN | PORTAL_ONLY | — | Tidak ada adapter |
| LLDIKTI Wilayah III | NOT_SUPPORTED (pembina, bukan penyedia API) | — | — |

> Belum ada koneksi resmi yang aktif. Semua hasil uji saat ini berasal dari Mock Provider atau HTTP palsu di test otomatis. Status **SANDBOX TESTED** dan **PRODUCTION VERIFIED** baru boleh ditulis setelah kredensial resmi diterima dan uji koneksi di Integration Center berhasil.

## Cara membaca dokumentasi ini

| Dokumen | Isi | Pembaca utama |
|---|---|---|
| [00-AUDIT-CODEBASE](00-AUDIT-CODEBASE.md) | Kondisi repository sebelum integrasi, sumber data, celah data | Tim pengembang |
| [01-RESEARCH-PROVIDERS](01-RESEARCH-PROVIDERS.md) | Hasil riset tiap provider dari sumber resmi | Tim pengembang, pimpinan |
| [02-ARCHITECTURE](02-ARCHITECTURE.md) | Lapisan integrasi, alur data, tabel, endpoint REST | Tim pengembang |
| [03-DATA-MAPPING](03-DATA-MAPPING.md) | Data Mapping Center, transform, value map, mapping bawaan | Integration Admin, BAA |
| [04-CREDENTIAL-AND-SECURITY](04-CREDENTIAL-AND-SECURITY.md) | Penyimpanan kredensial, RBAC, sanitasi log | Integration Admin, keamanan TI |
| [05-PDDIKTI-NEO-FEEDER](05-PDDIKTI-NEO-FEEDER.md) | Protokol & operasi Neo Feeder | Tim pengembang, operator PDDikti |
| [06-SISTER-API](06-SISTER-API.md) | Protokol & operasi SISTER | Tim pengembang, SDM |
| [07-OTHER-PROVIDERS](07-OTHER-PROVIDERS.md) | Registri provider tanpa API terverifikasi | Pimpinan, tim pengembang |
| [08-SETUP-SANDBOX](08-SETUP-SANDBOX.md) | Langkah menyiapkan sandbox | Integration Admin |
| [09-ACTIVATE-PRODUCTION](09-ACTIVATE-PRODUCTION.md) | Langkah aktivasi production | Integration Admin, pimpinan |
| [10-SYNC-WORKFLOW-AND-OPERATIONS](10-SYNC-WORKFLOW-AND-OPERATIONS.md) | Alur batch, persetujuan, penjadwal | Operator, Integration Admin |
| [11-ERRORS-RETRY-RECONCILIATION](11-ERRORS-RETRY-RECONCILIATION.md) | Kode galat, retry, dead letter, rekonsiliasi | Operator, tim pengembang |
| [12-TESTING-AND-UAT](12-TESTING-AND-UAT.md) | Test otomatis, skenario UAT, status uji | QA, operator |
| [13-PRIVACY-COMPLIANCE](13-PRIVACY-COMPLIANCE.md) | UU PDP, Satu Data, klasifikasi privasi | DPO, pimpinan |
| [14-CHANGELOG-API-VERSIONS](14-CHANGELOG-API-VERSIONS.md) | Versi API & riwayat perubahan | Tim pengembang |
| [15-ACCESS-REQUEST-CHECKLIST](15-ACCESS-REQUEST-CHECKLIST.md) | Daftar permohonan akses ke tiap lembaga | Pimpinan, Integration Admin |
| [references/OFFICIAL-SOURCES](references/OFFICIAL-SOURCES.md) | Daftar sumber resmi vs pihak ketiga | Semua |
| [references/API-DOCUMENTATION-LINKS](references/API-DOCUMENTATION-LINKS.md) | Tautan dokumentasi per provider | Tim pengembang |
| [references/ACCESS-AND-VERSION-VERIFICATION](references/ACCESS-AND-VERSION-VERIFICATION.md) | Prosedur verifikasi akses & versi | Integration Admin |

Dokumen riset awal yang menjadi dasar pekerjaan ini tetap disimpan di [One_Atma_Riset_Integrasi_Sistem_Pendidikan_Indonesia.md](One_Atma_Riset_Integrasi_Sistem_Pendidikan_Indonesia.md).

## Ringkasan cepat

- **Semua koneksi ke provider lewat backend.** Browser tidak pernah menerima kredensial, token, atau rahasia provider.
- **Kredensial terenkripsi**, ditampilkan hanya sebagai petunjuk tersamar, dapat dirotasi dan dicabut, dan hanya dikelola role **Integration Admin** (`integration_administrator`).
- **API Key/token internal One Atma (Sanctum) ditolak** bila dimasukkan sebagai kredensial provider.
- **Mapping berversi** dan dikelola lewat Data Mapping Center. Mapping bawaan dipasang sebagai **DRAFT** dan harus ditinjau lalu diaktifkan.
- **Operasi tulis wajib disetujui** oleh pejabat yang berbeda dari pembuat batch (maker-checker).
- **SYNCED hanya diberikan** bila provider mengembalikan ID eksternal yang valid. Bila tidak, record berhenti di ACCEPTED.
- **Tidak ada overwrite otomatis.** Perubahan data kampus setelah tersinkron menjadi CONFLICT/stale untuk ditinjau.
- **Fitur existing tetap jalan** walau provider belum dikonfigurasi atau sedang offline.

## Perintah operasional

```bash
php artisan integration:install {university?}      # registrasi provider + mapping draft bawaan
php artisan integration:process --limit=200        # proses antrean (terjadwal tiap menit)
php artisan integration:health-check               # uji koneksi provider aktif (terjadwal 05:30)
php artisan integration:reconcile --provider=...   # rekonsiliasi (terjadwal 02:30)
php artisan integration:sync {university} {provider} {internal_entity} {external_entity} --filter=key=value
```

> **Peringatan lingkungan lokal:** file `.env` lokal pengembang dapat menunjuk ke database production. Jangan menjalankan `migrate`, `db:seed`, atau `integration:install` di lingkungan lokal tanpa memastikan koneksi database. Verifikasi dilakukan lewat test suite (SQLite in-memory).
