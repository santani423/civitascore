# 10 — Alur Sinkronisasi & Operasional

## 1. Status sinkronisasi

| Status | Arti |
|---|---|
| LOCAL_DRAFT | Disiapkan, belum divalidasi |
| VALIDATED | Payload valid, siap diajukan |
| PENDING_APPROVAL | Menunggu persetujuan (operasi tulis) |
| APPROVED | Disetujui |
| QUEUED | Dalam antrean pengiriman |
| SENT | Sedang/sudah dikirim (lease 10 menit) |
| ACCEPTED | Provider menerima, tetapi **belum** ada ID eksternal yang memverifikasi |
| SYNCED | Provider mengembalikan ID eksternal valid. Referensi eksternal tersimpan. |
| REJECTED | Ditolak provider (pesan provider disimpan) |
| FAILED_AUTH | Autentikasi ditolak. Provider ditandai AUTH_FAILED. |
| FAILED_VALIDATION | Validasi lokal/versi gagal, tidak dikirim |
| RETRY_WAIT | Galat sementara, dijadwalkan ulang dengan backoff |
| CONFLICT | Data kampus berubah setelah insert tersinkron, atau provider melaporkan konflik |
| NEEDS_MANUAL_REVIEW | Dead letter: percobaan habis, lease kedaluwarsa, environment berubah, atau galat tak dikenal |
| CANCELLED | Dibatalkan/ditolak penyetuju, atau duplikat/tidak berubah |

**SYNCED tidak pernah diberikan tanpa respons valid berisi ID eksternal.** Operasi baca langsung SYNCED setelah respons valid.

## 2. Alur batch

```
Batch baru (operator, integration_sync.create)
 └─ pilih mapping AKTIF + filter (prodi, semester, angkatan, ID tertentu)
 └─ validasi per record:
      tidak valid ............................ FAILED_VALIDATION
      payload sama dengan yang sudah SYNCED .. CANCELLED (UNCHANGED)
      kunci idempotensi sedang diproses ...... CANCELLED (DUPLICATE)
      insert dengan data yang berubah ........ CONFLICT (tidak menimpa)
      lainnya ................................ VALIDATED
 └─ Ajukan:
      operasi tulis (insert/update) → PENDING_APPROVAL → pejabat lain menyetujui → QUEUED
      operasi baca/link → langsung QUEUED (tidak mengubah data provider)
 └─ Worker: klaim atomik → SENT → adapter → ACCEPTED/SYNCED/galat
```

Gerbang sebelum batch dibuat/diproses (urutan pemeriksaan):
`PROVIDER_NOT_SUPPORTED` → `PROVIDER_DISABLED` → `PRODUCTION_ACCESS_REQUIRED` → `CONNECTION_NOT_VERIFIED` → `CAPABILITY_RESEARCH_REQUIRED` → `CAPABILITY_NOT_VERIFIED`, serta `MAPPING_NOT_ACTIVE` dan `API_VERSION_MISMATCH`. Ukuran batch maks. `max_batch_size` (default 500).

## 3. Peran

| Peran | Kegiatan |
|---|---|
| Operator akademik/SDM (`sync.create`) | Membuat batch, mengajukan, membatalkan |
| Penyetuju (`sync.approve`, mis. pimpinan) | Menyetujui/menolak batch tulis milik orang lain |
| Integration Admin | Konfigurasi, kredensial, mapping, retry, rekonsiliasi |
| Auditor (`audit.read`) | Meninjau jejak audit |

## 4. Penjadwal & antrean

| Proses | Jadwal | Fungsi |
|---|---|---|
| `ProcessSyncRecord` (job) | Saat batch disetujui/diantrekan (`afterCommit`) | Mengirim satu record |
| `integration:process --limit=200` | Tiap menit | Memulihkan record SENT yang lease-nya habis (→ NEEDS_MANUAL_REVIEW, tidak dikirim ulang otomatis) dan memproses record QUEUED/RETRY_WAIT yang jatuh tempo |
| `integration:health-check` | 05:30 | Uji koneksi provider aktif |
| `integration:reconcile` | 02:30 | Rekonsiliasi semua provider |
| `integration:sync …` | Manual/cron (opsional) | Membuat batch terjadwal. Operasi tulis tetap menunggu persetujuan. |

Contoh batch terjadwal AKM per semester:
```bash
php artisan integration:sync <kode-univ> pddikti_neo_feeder student_term_activity InsertPerkuliahanMahasiswa --filter=academic_term_id=<uuid>
```

## 5. Operasi harian (checklist operator)

1. Buka **Integration Center**: periksa status koneksi semua provider aktif (hasil health check 05:30).
2. **Antrean Persetujuan**: tidak ada batch tertunda lebih dari 1 hari kerja.
3. **Galat & Retry**: tangani FAILED_AUTH (kredensial), REJECTED (perbaiki data kampus → kirim ulang), CONFLICT (tinjau sumber kebenaran), NEEDS_MANUAL_REVIEW.
4. **Rekonsiliasi**: tinjau referensi berstatus *stale*.
5. **Audit**: tinjau perubahan kredensial/konfigurasi (mingguan).

## 6. Integrasi dengan modul existing

- Modul existing **tidak diubah perilakunya**. Integration Layer membaca data mereka lewat entity source read-only.
- Halaman detail mahasiswa & dosen menampilkan panel **Integrasi Nasional** baca-saja (referensi eksternal & status record terakhir) untuk pemegang `integration_sync.read`.
- Sengaja **tidak ada tombol "sinkron"** di halaman modul. Semua pengiriman lewat batch yang tervalidasi, disetujui, dan diaudit.
