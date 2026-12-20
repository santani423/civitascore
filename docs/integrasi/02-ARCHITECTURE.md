# 02 — Arsitektur Integration Layer

## 1. Prinsip

1. **Backend-only.** Semua panggilan ke provider lewat `HttpTransport` di server. Frontend hanya memanggil `/api/v1/integration/*`.
2. **Adapter per provider** di balik satu kontrak (`Contracts/ProviderAdapter`). Modul domain (Academic, HR, KEU) tidak mengenal provider.
3. **Konfigurasi, bukan kode:** URL, versi API, timeout, retry, rate limit, kapabilitas terverifikasi, dan mapping disimpan di database. Kode nasional disimpan sebagai value map.
4. **Status jujur:** koneksi "connected" hanya setelah uji koneksi berhasil. SYNCED hanya dengan ID eksternal. Read-only bila ragu.
5. **Tidak ada overwrite otomatis** data kampus maupun data provider.

## 2. Alur

```
Modul (Academic/HR/KEU)
  → EntitySource (query read-only, tenant-scoped)
  → MappingService.map (transform + validasi aturan + hash)         [Validation, Mapping]
  → SyncEngine.createBatch (dedup idempotensi, deteksi konflik)       [VALIDATED / FAILED_VALIDATION / CONFLICT]
  → submit → PENDING_APPROVAL → approve (maker-checker)               [Approval]
  → QUEUED → ProcessSyncRecord (job) / integration:process            [Queue, Outbox]
  → klaim atomik (SENT, lease 10 menit)                               [Idempotency]
  → Adapter (NeoFeeder/Sister/Mock) → HttpTransport → API provider    [TLS, timeout, rate limit, correlation ID]
  → OperationResult → ACCEPTED → (ID eksternal valid) → SYNCED        [External Ref]
  → integration_external_references (active/stale)
  → IntegrationAuditor + CallLogger                                   [Audit, Log tersanitasi]
  → ReconciliationService (harian)                                    [Reconciliation]
```

## 3. Komponen (`app/Modules/Integration`)

| Komponen | File | Tanggung jawab |
|---|---|---|
| Registri provider | `Catalog/ProviderCatalog.php`, `Services/ProviderRegistry.php` | Katalog statis hasil riset (status, dokumen, kapabilitas, kredensial yang dibutuhkan) dan baris `integration_providers` per tenant |
| Kontrak adapter | `Contracts/ProviderAdapter.php`, `ProviderContext`, `OperationRequest`, `OperationResult`, `HealthResult` | Antarmuka seragam: `testConnection`, `execute`, `describeOperation`, `fetchReference` |
| Adapter | `Adapters/NeoFeeder/NeoFeederAdapter.php`, `Adapters/Sister/SisterAdapter.php`, `Adapters/Mock/MockProviderAdapter.php` | Protokol khusus provider |
| Transport | `Services/HttpTransport.php` | HTTPS wajib (HTTP hanya untuk host privat yang diizinkan), timeout, rate limit, tanpa redirect, pemetaan status HTTP ke kode galat |
| Kredensial | `Services/CredentialVault.php`, `Services/TokenManager.php` | Enkripsi, masking, rotasi, pencabutan, siklus token |
| Mapping | `Services/MappingService.php`, `Services/DefaultMappings.php`, `Services/ReferenceDataService.php` | Mapping berversi, transform, value map, data referensi |
| Sumber data | `Sources/*Source.php`, `Sources/EntitySourceRegistry.php`, `Sources/FeeAggregator.php` | 13 entitas read-only dari modul existing |
| Mesin sinkronisasi | `Services/SyncEngine.php`, `Jobs/ProcessSyncRecord.php` | Batch, persetujuan, antrean, retry/backoff, dead letter, pemulihan lease |
| Kesehatan | `Services/HealthCheckService.php` | Uji koneksi dan status koneksi |
| Rekonsiliasi | `Services/ReconciliationService.php` | Perbandingan hash, penandaan stale |
| Audit & log | `Services/IntegrationAuditor.php`, `Services/CallLogger.php`, `Support/LogSanitizer.php`, `Support/CorrelationId.php` | Audit, log panggilan tersanitasi, correlation ID |
| Galat | `Enums/IntegrationErrorCode.php`, `Exceptions/IntegrationException.php` | Pemetaan galat → status sinkron & status koneksi |
| Perintah | `Console/Integration*Command.php` | install, process, health-check, reconcile, sync |
| API | `Controllers/*`, `Routes/api.php` | 39 endpoint REST |

## 4. Tabel database

Migration: `Database/Migrations/2026_12_20_100000_create_integration_tables.php`. Semua tabel memiliki `university_id` (tenant-scoped).

| Tabel | Isi |
|---|---|
| `integration_providers` | Konfigurasi per provider: environment, versi API, URL sandbox/production, status akses & koneksi, timeout, retry (maks & backoff), rate limit, TTL token, scope, catatan izin, pemilik, Integration Admin, enable/disable, hasil uji terakhir, sinkron terakhir, pengaturan (whitelist) |
| `integration_credentials` | Kredensial terenkripsi per provider + environment + versi; hint tersamar; status active/rotated/revoked; token terenkripsi + kedaluwarsa |
| `integration_mappings` | Mapping berversi (draft/active/retired), aturan kolom, kolom kunci, field ID eksternal, versi API, sumber verifikasi |
| `integration_value_maps` | Nilai internal → kode provider per code set |
| `integration_reference_values` | Nilai referensi yang ditarik dari provider per environment |
| `integration_sync_batches` | Batch (outbox tingkat batch): filter, mapping & versi, status, hitungan, pembuat/penyetuju, correlation ID |
| `integration_sync_records` | Record per data: payload, kunci, hash, kunci idempotensi, status, percobaan, jadwal retry, galat terakhir, ID eksternal, ringkasan respons |
| `integration_external_references` | Pemetaan ID internal ↔ ID provider per environment (active/stale), hash payload terakhir |
| `integration_logs` | Log panggilan API tersanitasi: operasi, endpoint aman, status HTTP, durasi, hasil, galat |
| `integration_approvals` | Riwayat submit/approve/reject/cancel/retry |
| `integration_audit_events` | Audit: konfigurasi, kredensial, mapping, batch, koneksi, rekonsiliasi (konteks disanitasi, IP, user agent) |

Tidak ada tabel webhook, karena tidak ada provider yang terverifikasi mendukung webhook.

## 5. Endpoint REST (`/api/v1/integration`, `auth:sanctum` + `tenant.access`)

| Metode | Path | Izin |
|---|---|---|
| GET | `overview` | providers.read / mappings.read / sync.read |
| GET | `providers` | (sama) |
| GET | `providers/{code}` | providers.read (kredensial tersamar hanya dengan credentials.read) |
| PUT | `providers/{code}` | providers.update |
| POST | `providers/{code}/enable` · `disable` | providers.update |
| POST | `providers/{code}/test-connection` | providers.update (throttle 10/menit) |
| GET | `providers/{code}/dictionary/{operation}` | mappings.update (throttle 20/menit) |
| GET | `providers/{code}/credentials` | credentials.read |
| POST | `providers/{code}/credentials` | credentials.create / credentials.update (throttle 10/menit) |
| POST | `credentials/{id}/revoke` | credentials.delete |
| GET | `entities` | mappings.read / sync.create |
| GET · POST | `mappings` | mappings.read / sync.create · mappings.create |
| GET · PUT | `mappings/{id}` | mappings.read · mappings.update |
| POST | `mappings/{id}/activate` | mappings.approve |
| POST | `mappings/{id}/preview` | sync.create / mappings.update (throttle 30/menit) |
| GET | `providers/{code}/code-sets` · `code-sets/{set}` | mappings.read |
| POST | `providers/{code}/code-sets/{set}/pull` | mappings.update (throttle 10/menit) |
| PUT | `providers/{code}/code-sets/{set}/value-maps` | mappings.update |
| GET · POST | `batches` | sync.read · sync.create (throttle 20/menit) |
| GET | `batches/{id}` · `batches/{id}/records` | sync.read |
| POST | `batches/{id}/submit` | sync.create |
| POST | `batches/{id}/approve` · `reject` | sync.approve |
| POST | `batches/{id}/cancel` | sync.update / sync.create |
| GET | `approvals` | sync.approve |
| GET | `records/{id}` | sync.read (payload tersamar) |
| POST | `records/{id}/retry` | sync.update (throttle 30/menit) |
| GET | `errors` · `logs` · `external-references` · `entity-status` | sync.read |
| POST | `providers/{code}/reconcile` | sync.update (throttle 10/menit) |
| GET | `audit` | audit.read |

Prefiks izin: `integration_providers`, `integration_credentials`, `integration_mappings`, `integration_sync`, `integration_audit`. Parameter `{code}` dibatasi ke kode katalog.

Format respons mengikuti `ApiResponse`. Galat integrasi dirender sebagai 409 (belum dikonfigurasi/tidak didukung/konflik), 422 (validasi), atau 502 (galat provider), dengan `errors.code`. Respons tidak pernah memuat rahasia, token, atau stack trace.

## 6. Integration Center (frontend)

`frontend/src/integrasi`, menu **Integrasi Nasional**:

| Rute | Halaman |
|---|---|
| `/integrasi` | Dashboard: provider, antrean, galat, mapping, batch terbaru |
| `/integrasi/provider/:code` | Detail provider: status akses/koneksi, environment, konfigurasi, kredensial tersamar (rotasi/cabut), uji koneksi, kapabilitas, dokumentasi resmi vs pihak ketiga, checklist aktivasi |
| `/integrasi/provider/:code/referensi` | Data referensi & value map |
| `/integrasi/mapping`, `/integrasi/mapping/:id` | Data Mapping Center: editor aturan, versi, aktivasi, pratinjau payload, bandingkan dengan kamus provider |
| `/integrasi/sinkronisasi`, `/integrasi/sinkronisasi/:id` | Batch & detail record |
| `/integrasi/record/:id` | Detail record: payload tersamar, log panggilan, kirim ulang |
| `/integrasi/persetujuan` | Antrean persetujuan |
| `/integrasi/galat` | Galat & dead letter |
| `/integrasi/rekonsiliasi` | Rekonsiliasi & referensi eksternal |
| `/integrasi/log`, `/integrasi/audit` | Log API & audit |

Halaman detail mahasiswa dan dosen menampilkan panel **Integrasi Nasional** baca-saja (`EntityIntegrationPanel`), hanya untuk pengguna dengan `integration_sync.read`. **Tidak ada tombol sinkron** di halaman modul.

## 7. Ketahanan fitur existing

- Modul existing tidak memanggil Integration Layer. Integrasi membaca data mereka secara read-only.
- Provider yang dinonaktifkan atau offline hanya menunda record (RETRY_WAIT, tanpa menghitung percobaan). Fitur kampus tidak terpengaruh.
- Tidak ada perubahan skema pada tabel modul existing.
