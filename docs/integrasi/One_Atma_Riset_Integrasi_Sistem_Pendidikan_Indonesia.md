# Riset Integrasi One Atma / CivitasOne dengan Ekosistem Pendidikan Tinggi Indonesia

**Tanggal riset:** 20 Desember 2026  
**Sistem yang dikaji:** One Atma / CivitasOne untuk Universitas Katolik Indonesia Atma Jaya  
**Tujuan:** Menilai kemungkinan integrasi dengan sistem nasional Kemendiktisaintek dan lembaga pendidikan lain melalui API, Web Service, token, atau mekanisme akses resmi; merumuskan arsitektur, batasan, langkah implementasi, serta prompt audit/pengembangan untuk tim AI developer.

> **Kesimpulan utama:** Integrasi memungkinkan dan ada jalur resmi yang relevan, terutama PDDikti/Neo Feeder dan SISTER. Namun, API Key bukan tiket akses universal. Integrasi harus memakai kredensial dan hak akses resmi, mengikuti skema data dan prosedur instansi, serta dibangun melalui adapter yang terpisah dari domain utama One Atma. Tidak semua sistem nasional menyediakan API publik atau memberi izin untuk membaca/menulis semua data.

---

## 1. Ringkasan eksekutif

One Atma dapat diposisikan sebagai **Sistem Informasi Akademik dan Administrasi Kampus (SIAKAD) yang menjadi sumber data operasional internal**, lalu bertukar data dengan sistem nasional melalui konektor resmi. Pendekatan yang paling realistis adalah:

1. **PDDikti / Neo Feeder:** integrasi pelaporan dan sinkronisasi data pokok perguruan tinggi, mahasiswa, program studi, kurikulum, kelas/perkuliahan, nilai, aktivitas akademik, dan data lain sesuai fungsi Web Service serta ketentuan versi yang berlaku.
2. **SISTER:** integrasi data dosen, kepegawaian, Tridharma, publikasi, jabatan, sertifikasi dosen/profesi, sesuai API dan role yang disetujui.
3. **PDDikti API untuk kebutuhan lintas instansi / data terverifikasi:** mekanisme pengajuan akses API tersertifikasi; bukan akses otomatis hanya dengan membuat key di One Atma.
4. **Layanan lain (SNPMB, KIP Kuliah, SINTA, Simbelmawa, BAN-PT/LAM, Dukcapil, sistem beasiswa, dan mitra pendidikan):** perlu dikaji satu per satu. Jangan menganggap seluruhnya menyediakan endpoint yang dapat digunakan kampus secara langsung. Integrasi dapat berupa API, portal resmi, file pertukaran, SSO, atau proses manual terkontrol apabila tidak ada layanan API yang disetujui.

Prioritas awal yang direkomendasikan: **PDDikti/Neo Feeder + SISTER**, disusul registri integrasi untuk layanan lain setelah ada konfirmasi teknis dan legal dari Atma Jaya serta pemilik layanan.

---

## 2. Sistem nasional yang relevan

### 2.1 PDDikti — Pangkalan Data Pendidikan Tinggi

PDDikti merupakan pusat data nasional penyelenggaraan pendidikan tinggi. Portal PDDikti menyebut adanya fasilitas **Akses API** untuk integrasi data otomatis oleh instansi dan organisasi yang memenuhi persyaratan. Aksesnya merupakan layanan tersertifikasi dan perlu diajukan.

Sumber:
- Portal PDDikti: https://pddikti.kemdikbudristek.net/
- Standar pelayanan permohonan API PDDikti pada dokumen Kementerian: https://kemdiktisaintek.go.id/wp-content/uploads/2022/11/SK-Standar-Pelayanan-Publik.pdf
- Laporan Kinerja Pusdatin 2025, ekosistem PDDikti: https://www.kemdiktisaintek.go.id/api/file/humas-production/books/2026/8/pdfs/d2ae3837-384c-49a6-9e50-d16ae79ed3fe/Laporan_Kinerja_Pusdatin_Tahun_2025.pdf

**Implikasi untuk One Atma**
- PDDikti bukan database yang boleh diakses langsung dengan koneksi SQL.
- One Atma perlu menggunakan interface resmi yang diberikan oleh pengelola PDDikti, atau jalur pelaporan kampus yang memang ditetapkan.
- Perlu pemetaan kode institusi, program studi, periode akademik, status mahasiswa, mata kuliah, kelas, dosen, nilai, dan data akademik lain ke standar nasional.
- Data yang dikirim harus melewati validasi, rekonsiliasi, dan persetujuan operator/pejabat kampus sesuai tata kelola internal.
- Jangan membuat asumsi bahwa seluruh data nasional dapat diambil kembali melalui API. Cakupan akses ditentukan oleh izin, endpoint, tujuan pemanfaatan, dan dokumentasi resmi.

### 2.2 Neo Feeder PDDikti — jalur operasional pelaporan kampus

Dokumentasi dan materi LLDIKTI menggambarkan pola integrasi sistem akademik kampus (SIAKAD), PMB, dan aplikasi lain menuju Neo Feeder melalui mapping dan Web Service Client, lalu autentikasi/validasi pada sisi layanan Feeder.

Sumber:
- Panduan admin perguruan tinggi PDDikti/Feeder: https://pdti.umj.ac.id/storage/2024/02/USER-GUIDE-UX-FEEDER-PDDIKTI-Admin-PT.pdf
- Materi Web Service Neo Feeder dari LLDIKTI: https://lldikti3.kemdiktisaintek.go.id/
- Materi integrasi SIAKAD/PMB dengan Neo Feeder: https://lldikti1.kemdiktisaintek.go.id/a/perkuat-tata-kelola-pelaporan-pddikti-lldikti-wilayah-i-sukses-gelar-workshop-pddikti-dan-neo-feeder-bagi-pts
- Referensi fungsi Web Service Neo Feeder (materi LLDIKTI): https://lldikti6.id/wp-content/uploads/2026/10/Neo-Feeder-PDDikti-Ghufron-1.pdf

**Pola implementasi**
1. Data transaksi akademik dibuat dan dikelola di One Atma.
2. Data masuk ke staging / antrean integrasi.
3. Adapter memetakan struktur internal ke format Neo Feeder/PDDikti.
4. Adapter melakukan validasi lokal sebelum mengirim.
5. Permintaan dikirim ke Web Service sesuai versi dan autentikasi resmi.
6. Response, error, dan ID referensi dari sistem nasional disimpan.
7. Operator memeriksa data yang gagal, melakukan perbaikan, dan mengulang pengiriman secara aman.
8. Dashboard menampilkan status: Draft, Ready, Submitted, Accepted, Rejected, Needs Review, Synced.

**Penting:** Versi Neo Feeder, metode API (SOAP/REST), endpoint, daftar fungsi, dan skema data dapat berubah. Riset ini tidak menetapkan endpoint produksi atau payload final. Tim harus memperoleh dokumentasi resmi dan akses sandbox yang berlaku untuk institusi.

### 2.3 SISTER — integrasi dosen dan Tridharma

Panduan resmi SISTER Cloud menyatakan API ditujukan bagi perguruan tinggi yang memiliki sistem kampus atau kepegawaian sendiri. Data yang disebut dapat diintegrasikan mencakup:
- Kepegawaian
- Tridharma (pendidikan/pengajaran, penelitian, pengabdian)
- Publikasi
- Jabatan
- Sertifikasi dosen
- Sertifikasi profesi
- Data terkait lainnya sesuai layanan

Sumber resmi:
- Panduan API SISTER Cloud: https://sister.kemdiktisaintek.go.id/panduan/detail/21829793658649

Panduan menyebut adanya endpoint sandbox dan production. Akses membutuhkan akun/peran yang ditetapkan Admin PT (misalnya role WS Basic), kredensial API dan token. Panduan menjelaskan token diperoleh melalui API authorize dan memiliki masa berlaku sesi (panduan yang ditemukan menyebut 60 menit). Implementasi harus memeriksa dokumentasi terbaru sebelum menetapkan TTL atau mekanisme autentikasi di kode.

**Implikasi untuk One Atma**
- Modul SDM/dosen dapat menjadi sumber data internal, tetapi perlu field mapping dan quality checks.
- Hindari sinkronisasi dua arah tanpa aturan pemilik data (system of record).
- Tetapkan apakah One Atma mengirim data ke SISTER, menarik data tertentu, atau hanya menampilkan status/referensi.
- Catat setiap perubahan, siapa yang mengubah, waktu, sumber, dan hasil sinkronisasi.

### 2.4 Satu Data Diktisaintek dan regulasi 2026

Permendiktisaintek Nomor 14 Tahun 2026 tentang Satu Data Pendidikan Tinggi, Sains, dan Teknologi berstatus berlaku sejak 11 Agustus 2026. Regulasi ini mengatur standar data, metadata, interoperabilitas, kode referensi, data induk, peran Walidata/Produsen Data, serta siklus tata kelola data. PDDikti ditetapkan sebagai pusat integrasi data nasional dan perguruan tinggi wajib melaporkan data secara berkala.

Sumber:
- JDIH BPK: https://peraturan.bpk.go.id/Details/359281/permendikti-saintek-no-14-tahun-2026-satu-data-pendidikan-tinggi-sains-dan-tekno
- Dokumen peraturan: https://peraturan.bpk.go.id/Download/424808/Permendiktisaintek%20Nomor%2014%20Tahun%202026.pdf

**Dampak desain**
- Data One Atma harus memiliki metadata, definisi, referensi, dan validasi yang jelas.
- Kode institusi, program studi, jenjang, periode, status, dan atribut penting harus mengikuti referensi resmi bila diwajibkan.
- Rancang integrasi dengan prinsip interoperabilitas, bukan hard-code untuk satu versi endpoint.
- Buat pemetaan versi, perubahan skema, serta audit trail atas transformasi dan pelaporan.

### 2.5 Sistem dan lembaga lain yang layak diteliti

| Sistem/lembaga | Potensi hubungan dengan One Atma | Status awal / pendekatan |
|---|---|---|
| SISTER | Dosen, SDM akademik, Tridharma, jabatan, sertifikasi | API resmi tersedia; perlu akun, role, token, dan pemetaan |
| SINTA | Publikasi, profil peneliti, afiliasi, indeksasi | Perlu verifikasi apakah ada API resmi yang tersedia bagi kampus dan scope akses; jangan scraping tanpa izin |
| SIMBELMAWA | Program kemahasiswaan, kegiatan, kompetisi, layanan terkait | Cek skema integrasi/portal dan kewenangan; jangan mengasumsikan API publik |
| SNPMB | Seleksi nasional / jalur penerimaan yang dikelola nasional | Perlu konfirmasi peran PT dan mekanisme resmi; PMB internal One Atma tetap harus dipisahkan dari sistem seleksi nasional |
| KIP Kuliah / layanan beasiswa | Validasi/administrasi penerima dan data terkait bantuan | Data sensitif; integrasi hanya lewat kanal dan kewenangan resmi, dengan persetujuan dan pembatasan akses |
| BAN-PT / LAM | Data akreditasi, program studi, instrumen dan bukti | Integrasi potensial melalui layanan resmi, portal, atau pengumpulan dokumen; API harus dikonfirmasi |
| Dukcapil / SIAK | Validasi identitas/NIK | Jangan mengakses secara langsung atau menyimpan data berlebihan; perlu kerja sama dan prosedur sah |
| LLDIKTI | Pembinaan, monitoring, layanan regional, pelaporan | Dapat menjadi pihak konsultasi dan verifikasi proses; bukan otomatis penyedia API bebas |
| Dapodik / sistem pendidikan dasar-menengah | Data lintas jenjang, asal sekolah, kemungkinan validasi | PDDikti dapat berada dalam ekosistem pertukaran lintas instansi; One Atma perlu akses/izin khusus jika membutuhkan data langsung |
| Satu Data Indonesia | Standar dan tata kelola pertukaran data pemerintah | Relevan sebagai prinsip interoperabilitas; tidak berarti setiap kampus otomatis memiliki akses ke semua dataset |

**Klasifikasi yang wajib dibuat dalam proyek**
- **Confirmed official API:** ada dokumentasi resmi dan akses dapat diajukan.
- **Institutional API / web service:** layanan ada, tetapi hanya untuk institusi/akun yang diotorisasi.
- **Portal-only / file exchange:** tidak ada API publik yang telah dikonfirmasi.
- **Unknown / requires outreach:** harus dikonfirmasi ke pemilik layanan.
- **Not permitted:** tidak ada izin atau dasar pemrosesan yang memadai.

Jangan menyatakan sebuah sistem “sudah terintegrasi” hanya karena bisa dibuka melalui browser atau data dapat ditemukan di halaman publik.

---

## 3. Akses Key, API Key, Token, dan autentikasi

Istilah “Access Key” harus dipecah menjadi jenis yang benar:

| Jenis | Fungsi | Penggunaan yang tepat |
|---|---|---|
| API Key | Mengidentifikasi aplikasi/client; terkadang mengotorisasi scope terbatas | Gunakan jika provider memang mendukung API key; simpan server-side |
| Access Token | Token sementara untuk request yang telah terautentikasi/diotorisasi | Simpan dengan TTL, refresh/authorize sesuai dokumentasi |
| Client ID + Client Secret | Identitas client pada OAuth atau mekanisme sejenis | Simpan secret di backend; jangan expose ke frontend |
| Username/password Web Service | Kredensial akun layanan sesuai mekanisme provider | Hanya backend; rotasi dan pembatasan akses |
| Institutional account / role | Menentukan kewenangan user operator kampus | Dikelola oleh Admin PT; jangan menggunakan akun personal tanpa tata kelola |
| One Atma Integration Key | Credential internal untuk mengakses endpoint One Atma | Tidak memberi hak akses otomatis ke PDDikti/SISTER; hanya mengamankan API internal One Atma |

**Rekomendasi keamanan**
- Semua integrasi eksternal berjalan dari backend Laravel, bukan langsung dari React browser.
- Secret disimpan di environment/secret manager, tidak di repository, database plaintext, log, atau frontend bundle.
- Pisahkan credential per environment: local, sandbox, staging, production.
- Gunakan least privilege, allowlist scope, rate limit, TLS, IP restriction bila diwajibkan, rotasi credential, dan monitoring.
- Token memiliki expiry; jangan hard-code token permanen.
- Redact password, token, NIK, data pribadi, dan payload sensitif pada log.
- Buat revocation/disable credential, alert atas kegagalan autentikasi, serta prosedur rotasi.
- Gunakan idempotency key atau strategi deduplikasi untuk mencegah record ganda saat retry.
- Semua operasi tulis harus memiliki audit log dan mekanisme approval sesuai risiko.

---

## 4. Arsitektur integrasi yang direkomendasikan

### 4.1 Prinsip

Jangan menanam logic PDDikti/SISTER langsung ke controller atau komponen frontend. Gunakan **Integration Layer / Anti-Corruption Layer** agar perubahan API eksternal tidak merusak modul akademik.

```text
React + Vite + TypeScript
        |
        | One Atma REST API
        v
Laravel Application
  ├── Academic / PMB / Student / Lecturer / HR / Exams
  ├── Authorization + Approval + Audit Log
  ├── Integration Registry & Admin UI
  ├── Integration Domain Services
  ├── Mapping / Validation / Normalization
  ├── Outbox + Queue + Retry + Dead Letter
  └── Integration Adapters
        ├── PDDikti / Neo Feeder Adapter
        ├── SISTER Adapter
        ├── SINTA Adapter (only if officially supported)
        ├── SNPMB Adapter (only if authorized interface exists)
        └── Other Partner Adapter
                 |
                 v
        Official APIs / Web Services / Approved Portal
```

**Stack berdasarkan konteks One Atma**
- Backend: Laravel 13 / PHP 8.4, REST API.
- Frontend: React + Vite + TypeScript, Tailwind, shadcn/ui, React Router, state/data layer sesuai codebase saat ini.
- Database: MySQL.
- Queue/cache: Redis bila konfigurasi dan deployment sudah tersedia; bila belum, gunakan queue driver yang benar-benar didukung lingkungan dan siapkan monitoring.
- HTTP client: Laravel HTTP Client atau client yang sudah dipakai codebase.
- Jangan mengganti stack atau melakukan rewrite sistem inti hanya demi integrasi.

### 4.2 Modul yang perlu dibangun

1. **Integration Registry**
   - Nama provider, jenis koneksi, environment, status, owner, scope, versi API.
   - Credential reference (bukan secret plaintext).
   - Sandbox/production flag.
   - Status koneksi dan health check.

2. **Credential Vault / Config**
   - Secret terenkripsi atau external secret manager.
   - Credential masking, rotasi, expiry, revoke.
   - Akses hanya untuk role tertentu.

3. **Mapping Center**
   - Mapping field internal ↔ field provider.
   - Mapping kode fakultas/prodi/jenjang/periode/status.
   - Versioning mapping.
   - Preview dan validasi sebelum submit.

4. **Sync Jobs**
   - Manual sync, scheduled sync, retry.
   - Per-record status dan batch status.
   - Idempotency, deduplication, retry policy, dead-letter queue.

5. **Data Validation**
   - Required fields, format, reference codes, relational consistency.
   - Validasi lokal dan hasil validasi remote.
   - Blocking errors vs warnings.

6. **Approval & Change Control**
   - Draft → Review → Approved → Submitted → Confirmed.
   - Approval untuk operasi berisiko tinggi atau perubahan data sensitif.
   - Pemisahan operator, approver, dan integration admin.

7. **Audit & Monitoring**
   - Siapa, kapan, data apa, provider, operation, response code, correlation ID.
   - Payload sensitif disensor.
   - Dashboard error, latency, retry, mismatch, backlog.
   - Alert bila credential expired atau sinkronisasi gagal.

8. **Reconciliation**
   - Membandingkan data One Atma dengan status/data hasil integrasi.
   - Laporan mismatch, data tertolak, record belum dilaporkan, dan duplikasi.
   - Jangan otomatis overwrite data kampus berdasarkan data eksternal tanpa aturan source-of-truth.

### 4.3 Usulan status sinkronisasi

`LOCAL_DRAFT → VALIDATED → PENDING_APPROVAL → APPROVED → QUEUED → SENT → ACCEPTED`

Status alternatif:
- `REJECTED`
- `RETRY_WAIT`
- `FAILED_AUTH`
- `FAILED_VALIDATION`
- `CONFLICT`
- `NEEDS_MANUAL_REVIEW`
- `CANCELLED`
- `SYNCED`

Setiap record/batch menyimpan:
- provider + API version
- external reference ID
- payload hash
- request/correlation ID
- timestamps
- attempts + next retry
- sanitized request/response
- status dan error code
- user/operator/approver

---

## 5. Data domain One Atma dan kandidat integrasi

| Domain One Atma | Kandidat provider | Arah yang mungkin | Catatan |
|---|---|---|---|
| Institusi, fakultas, prodi | PDDikti / Neo Feeder | Mapping / referensi / pelaporan | Gunakan kode nasional resmi |
| PMB / calon mahasiswa | PDDikti, SNPMB, layanan beasiswa | Terbatas; pelaporan setelah status/registrasi tertentu | Jangan menganggap SNPMB dapat diakses langsung |
| Mahasiswa dan biodata | Neo Feeder / PDDikti | Push pelaporan; read sesuai izin | Data pribadi, minimisasi, validasi |
| Status akademik, KRS, kelas | Neo Feeder / PDDikti | Push / sync | Sesuaikan periode dan aturan pelaporan |
| Nilai, aktivitas kuliah, kelulusan | Neo Feeder / PDDikti | Push / pelaporan | Approval dan rekonsiliasi wajib |
| Dosen dan SDM | SISTER | Push / sinkronisasi terbatas | Tentukan master system per atribut |
| Tridharma, publikasi, sertifikasi | SISTER; SINTA bila ada kanal resmi | Integrasi sesuai API dan izin | Perlu validasi data dosen dan afiliasi |
| Kemahasiswaan / organisasi / kompetisi | SIMBELMAWA atau layanan terkait | Belum dipastikan | Konfirmasi mekanisme resmi |
| Akreditasi / mutu | BAN-PT / LAM | Portal, file, atau API bila tersedia | Bukti dan dokumen perlu workflow |
| Validasi identitas | Dukcapil / layanan resmi | Hanya jika akses sah disetujui | NIK termasuk data pribadi |
| Alumni / verifikasi ijazah | PDDikti / SIVIL | Verifikasi atau deep link; API hanya jika diizinkan | Jangan membuat klaim verifikasi sendiri |

---

## 6. Tata kelola, legal, dan privasi

Integrasi data pendidikan harus memenuhi setidaknya:
- UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (PDP).
- UU No. 12 Tahun 2012 tentang Pendidikan Tinggi.
- Permendiktisaintek No. 14 Tahun 2026 tentang Satu Data Diktisaintek.
- Kebijakan/ketentuan teknis PDDikti, Neo Feeder, SISTER, dan pemilik layanan.
- Kebijakan privasi, retensi, akses, dan keamanan internal Universitas Atma Jaya.

Prinsip implementasi:
1. Tentukan tujuan pemrosesan dan dasar hukum/otorisasi setiap kategori data.
2. Minimalkan data yang ditarik dan disimpan.
3. Tentukan role dan tujuan akses; hindari akses massal yang tidak diperlukan.
4. Buat data retention/deletion policy dan prosedur koreksi data.
5. Sediakan audit log untuk akses dan perubahan.
6. Lindungi data mahasiswa, dosen, NIK, kontak, dokumen, dan data sensitif.
7. Lakukan security review dan uji kebocoran credential sebelum production.
8. Dapatkan persetujuan pimpinan/pejabat data dan koordinasi operator PDDikti/SISTER sebelum koneksi production.

Sumber regulasi PDP:
- UU 27/2022: https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022

---

## 7. Prosedur akses resmi yang perlu dipersiapkan

### PDDikti API
Standar pelayanan Kementerian yang ditemukan mencantumkan unsur berikut:
- Identitas pemohon/institusi dan tujuan penggunaan.
- Bagi pemohon eksternal, kerja sama diprioritaskan.
- Surat permohonan akses data oleh pimpinan/pejabat yang berwenang.
- Detail kebutuhan data, pemegang data, dan tujuan pemanfaatan.
- Persyaratan data balikan bila diwajibkan.
- Verifikasi dan validasi dokumen oleh pengelola PDDikti.
- Akses dan manual penggunaan diberikan setelah proses disetujui.

Dokumen standar pelayanan lama mencantumkan target waktu tertentu, sedangkan dokumen pelayanan Pusdatin 2025 yang ditemukan menyebut waktu berbeda. Karena itu **jangan menjanjikan SLA pengajuan berdasarkan dokumen lama**; konfirmasi ketentuan terbaru langsung ke Pusdatin/PDDikti.

Sumber:
- Standar pelayanan Kementerian: https://kemdiktisaintek.go.id/wp-content/uploads/2022/11/SK-Standar-Pelayanan-Publik.pdf
- Standar pelayanan Pusdatin 2025: https://kemdiktisaintek.go.id/api/file/humas-production/services/2026/9/decree_file/a73bcdb0-194d-4375-9ace-8d4c44a6f7ef/SK_STANDAR_PELAYANAN_PUSDATIN_2025.pdf

### SISTER API
- Koordinasikan dengan Admin PT SISTER.
- Tambahkan akun/role integrasi yang tepat, misalnya WS Basic sesuai panduan.
- Gunakan kredensial dan token dari proses resmi.
- Uji di sandbox.
- Pastikan scope dan izin operasi.
- Baru pindah ke production setelah tes, approval, dan monitoring disiapkan.

---

## 8. Rencana implementasi bertahap

### Phase 0 — Discovery dan compliance
- Inventarisasi modul dan entity One Atma yang sudah ada.
- Temukan operator PDDikti, Admin SISTER, pemilik data, dan pejabat pemberi persetujuan di Atma Jaya.
- Dapatkan dokumentasi API/WS terbaru dan daftar fungsi yang diizinkan.
- Buat data flow diagram, daftar data pribadi, serta penilaian risiko.
- Klasifikasikan integrasi sebagai confirmed / pending access / portal-only / unsupported.

**Output:** Integration feasibility matrix, daftar data, RACI, dan keputusan scope MVP.

### Phase 1 — Foundation
- Integration Registry dan konfigurasi provider.
- Credential management.
- Adapter interface.
- Queue, outbox, retry, idempotency.
- Audit log dan monitoring.
- Mapping center dan validasi.
- Admin dashboard.

**Output:** kerangka integrasi yang tidak bergantung pada satu provider.

### Phase 2 — PDDikti / Neo Feeder sandbox
- Integrasi autentikasi dan koneksi sandbox.
- Mapping data referensi dan master.
- Implementasi read/write hanya pada fungsi resmi yang diizinkan.
- Uji validasi, error handling, retry, deduplication.
- Simulasi record gagal dan perubahan skema.
- Persetujuan operator dan UAT.

**Output:** konektor sandbox teruji, bukan langsung production.

### Phase 3 — SISTER sandbox
- Implementasi token/session management.
- Mapping dosen, kepegawaian, Tridharma, publikasi, jabatan, sertifikasi.
- Uji create/update/read sesuai hak akses.
- Audit perubahan dan reconciliation.

**Output:** integrasi SISTER yang dapat diuji end-to-end.

### Phase 4 — Production & operational readiness
- Persetujuan resmi dan credential production.
- Secrets management dan rotasi.
- Monitoring, alert, incident response.
- Operator manual fallback.
- SOP sinkronisasi, koreksi, dan eskalasi.
- Backup, recovery, dan audit.

**Output:** deployment terkontrol dan terdokumentasi.

### Phase 5 — Provider expansion
- SINTA, SNPMB, SIMBELMAWA, beasiswa, BAN-PT/LAM, verifikasi ijazah, atau mitra lain.
- Setiap provider hanya diaktifkan setelah API/scope/otorisasi diverifikasi.
- Jangan membuat adapter fiktif atau memakai scraping sebagai pengganti API resmi.

---

## 9. Acceptance criteria

Integrasi belum boleh disebut selesai hanya karena tombol “Connect” atau form API Key sudah dibuat.

Kriteria minimal:
1. Dokumentasi provider dan versi API teridentifikasi.
2. Scope akses dan pemilik credential tercatat.
3. Credential disimpan aman dan tidak terlihat di browser/log.
4. Sandbox test berhasil untuk operasi yang benar-benar didukung.
5. Mapping dan validasi data memiliki test otomatis.
6. Tidak ada record ganda akibat retry.
7. Error provider ditampilkan secara operasional dan dapat ditindaklanjuti.
8. Status sinkronisasi per record/batch bisa ditelusuri.
9. Audit trail dan masking data sensitif berjalan.
10. Ada rekonsiliasi, approval, dan manual recovery.
11. UAT ditandatangani operator/pemilik data kampus.
12. Production hanya berjalan setelah izin resmi dan security review.

---

## 10. Risiko dan mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Mengira API Key internal memberi akses PDDikti | Integrasi gagal / akses tidak sah | Pisahkan internal key dan credential provider; proses akses resmi |
| API/versi berubah | Sinkronisasi rusak | Adapter per provider, API versioning, contract tests |
| Data One Atma tidak sesuai referensi nasional | Rejection atau data mismatch | Mapping center, validation, reference tables |
| Retry membuat duplikasi | Data pelaporan ganda | Idempotency, unique constraints, remote reference |
| Secret bocor ke frontend/Git/log | Risiko keamanan | Backend-only, secret vault, masking, rotation |
| Data sensitif diproses berlebihan | Risiko privasi dan compliance | Data minimization, scope, retention, DPIA/assessment |
| Sinkronisasi dua arah konflik | Data saling menimpa | Source-of-truth per atribut, approval, reconciliation |
| Sistem nasional tidak menyediakan API publik | Fitur tidak dapat diimplementasikan seperti asumsi | Discovery, kerja sama resmi, portal/file exchange yang disetujui |
| Operator kampus belum menyetujui proses | Operasional dan pelaporan tidak sah/akurat | SOP, RACI, approval workflow, UAT |

---

## 11. Kesimpulan dan rekomendasi

**Rekomendasi:** Bangun One Atma sebagai sistem kampus dengan **Integration Layer yang modular**, kemudian prioritaskan:
1. PDDikti/Neo Feeder untuk pelaporan akademik resmi.
2. SISTER untuk dosen, SDM akademik, dan Tridharma.
3. PDDikti API tersertifikasi untuk kebutuhan pertukaran/akses data yang disetujui.
4. Provider lainnya melalui feasibility review, bukan asumsi endpoint.

Jangan membangun “satu Access Key untuk semua lembaga”. Buat **Integration Registry** yang mengelola provider, environment, credential, scope, token, mapping, status, dan audit secara terpisah. Akses One Atma ke provider nasional harus mengikuti hak akses yang diberikan provider.

**Hal yang belum dapat dipastikan hanya dari riset publik:** scope data yang akan diberikan kepada Atma Jaya, operasi write/read yang diizinkan untuk akun institusi, endpoint produksi dan versi terbaru Neo Feeder, ketersediaan API untuk SNPMB/SINTA/SIMBELMAWA/BAN-PT/LAM, serta persyaratan kerja sama yang spesifik. Hal-hal ini perlu konfirmasi resmi dari pengelola sistem dan pejabat kampus.

---

# 12. Prompt yang telah diperbaiki untuk AI Developer

Salin prompt berikut ke AI coding agent yang memiliki akses ke repository One Atma.

## PROMPT — Deep Audit & Implementation Plan Integrasi One Atma dengan Sistem Pendidikan Nasional Indonesia

Anda bertindak sebagai **Senior Software Architect, Integration Engineer, Data Governance Specialist, dan Security Engineer**. Lakukan riset, audit repository, dan susun rencana implementasi integrasi One Atma / CivitasOne milik Universitas Katolik Indonesia Atma Jaya dengan sistem pendidikan nasional Indonesia.

### Tujuan
Menilai dan menyiapkan integrasi resmi dengan Kemendiktisaintek, PDDikti/Neo Feeder, SISTER, serta lembaga pendidikan atau layanan terkait lainnya menggunakan API, Web Service, access token, API key, OAuth, institutional credentials, atau mekanisme pertukaran data resmi yang benar-benar didukung.

Jangan berasumsi semua provider menyediakan API publik. Jangan menganggap API Key internal One Atma memberi hak akses ke sistem pemerintah. Semua koneksi harus berbasis dokumentasi, akses, scope, dan izin resmi.

### Konteks dan batasan proyek
- Sistem: One Atma / CivitasOne untuk Universitas Katolik Indonesia Atma Jaya.
- Backend: Laravel 13 / PHP 8.4, REST API.
- Frontend: React + Vite + TypeScript, Tailwind, shadcn/ui, React Router, dan library state/data yang sudah digunakan repository.
- Database: MySQL.
- Queue/cache: gunakan Redis hanya bila sudah tersedia dan konfigurasi aktif; audit deployment sebelum mengandalkannya.
- Modul yang relevan: PMB, mahasiswa, akademik, dosen, SDM, ujian, kemahasiswaan, laporan, approval workflow, notifications, audit log, file management.
- Pertahankan stack, struktur, API contract, business rules, database, autentikasi, role/permission, dan modul yang telah berjalan. Jangan melakukan rewrite besar atau menghapus fitur existing.
- Jangan mengubah production data atau melakukan pengiriman ke sistem eksternal selama fase audit.

### Tahap 1 — Audit repository secara menyeluruh
Periksa repository yang tersedia:
- Struktur backend dan frontend.
- Entity/model, migration, schema, relasi, dan data dictionary.
- API routes, controller, service, job, event, listener, middleware.
- Authentication, role, permission, approval workflow.
- Modul PMB, student, academic, lecturer, HR, exams, kemahasiswaan, reports.
- Existing integration, HTTP clients, environment configuration, queue, logging, audit.
- Deployment, secret management, dan konfigurasi Redis/queue.
- UI admin dan halaman yang mungkin menampung pengelolaan integrasi.

Buat laporan:
- Fitur yang sudah tersedia.
- Data yang sudah disimpan dan belum disimpan.
- Field yang cocok dengan standar PDDikti/SISTER.
- Field yang belum ada atau perlu normalisasi.
- Risiko integrasi terhadap fitur existing.
- File/path repository yang relevan sebagai bukti audit.
- Gap analysis dengan kategori Critical / High / Medium / Low.

Jangan mengarang file, route, model, endpoint, atau kemampuan aplikasi. Verifikasi semuanya dari repository.

### Tahap 2 — Riset provider dan validasi dokumentasi
Lakukan riset terkini dari sumber resmi:
- PDDikti API dan prosedur akses data.
- Neo Feeder PDDikti, versi aktif, Web Service, autentikasi, fungsi, schema, sandbox/production.
- SISTER Cloud API, role, kredensial, token, TTL, endpoint, sandbox/production.
- SINTA.
- SNPMB.
- SIMBELMAWA.
- KIP Kuliah / layanan beasiswa.
- BAN-PT dan LAM.
- LLDIKTI.
- Dukcapil/SIAK hanya jika relevan dan memiliki jalur akses resmi.
- Satu Data Diktisaintek dan regulasi interoperabilitas.
- UU Pelindungan Data Pribadi dan kebijakan pemrosesan data pendidikan.

Untuk setiap provider, tampilkan:
1. Fungsi dan tujuan sistem.
2. Bukti dokumentasi resmi.
3. Apakah API/Web Service tersedia.
4. Apakah akses bersifat publik, institutional, approval-based, atau belum diketahui.
5. Metode autentikasi yang terverifikasi.
6. Sandbox dan production.
7. Data read/write yang benar-benar didukung.
8. Persyaratan institusi dan kerja sama.
9. Keterbatasan dan risiko.
10. Status: CONFIRMED, NEEDS ACCESS, NEEDS OFFICIAL CONFIRMATION, PORTAL/FILE ONLY, atau NOT SUPPORTED.

Cantumkan sumber, URL, tanggal pemeriksaan, dan pisahkan fakta terverifikasi dari asumsi.

### Tahap 3 — Buat Integration Feasibility Matrix
Buat tabel per provider dan per domain data:
- Institution / faculty / study program.
- PMB / applicants.
- Student identity and status.
- Curriculum / courses / class / semester.
- KRS / learning activity / grades / graduation.
- Lecturer / HR / employment.
- Tridharma / publication / certification.
- Student affairs / competitions / scholarships.
- Accreditation / quality.
- Identity verification / diploma validation.

Untuk tiap pasangan provider-domain, tuliskan:
- Arah data (One Atma → Provider, Provider → One Atma, atau read-only).
- Tujuan bisnis.
- Data field.
- API/WS function yang terdokumentasi.
- Permission/scope.
- Validation/mapping.
- Approval owner.
- Risiko data pribadi.
- Status feasibility.

### Tahap 4 — Desain arsitektur integrasi
Rancang modular Integration Layer tanpa mengubah domain utama One Atma:
- Integration Registry.
- Provider Adapter interface.
- PDDikti/Neo Feeder Adapter.
- SISTER Adapter.
- Provider adapter lain hanya jika API dan izin terverifikasi.
- Credential/secret management.
- API versioning.
- Mapping center.
- Reference data/code tables.
- Validation engine.
- Outbox pattern.
- Queue jobs.
- Retry/backoff/dead-letter.
- Idempotency dan deduplication.
- Sync status per record dan batch.
- Approval workflow.
- Audit trail.
- Reconciliation.
- Monitoring, health checks, alerts.
- Admin UI untuk konfigurasi, mapping, sync history, error, dan credential status.

Jelaskan diagram, alur request/response, ownership data, error handling, dan batas backend/frontend. Semua secret provider harus backend-only.

### Tahap 5 — Data mapping dan governance
Buat data dictionary mapping:
- One Atma field.
- Provider field.
- Format/type.
- Required/optional.
- Transformasi.
- Reference code.
- Validation.
- Data owner/source of truth.
- Privacy classification.
- Retention.
- Error behavior.

Tetapkan source-of-truth per field. Jangan membuat sinkronisasi dua arah yang dapat saling menimpa data tanpa kebijakan konflik. Gunakan standar dan kode referensi resmi jika diwajibkan.

### Tahap 6 — Security dan compliance
Audit dan rancang:
- Credential storage, encryption, rotation, revocation.
- OAuth/token lifecycle atau metode provider sesuai dokumentasi.
- Least privilege dan scope.
- Role-based access.
- TLS, rate limit, timeout, retry.
- IP allowlist jika provider mensyaratkan.
- Secret masking di log dan UI.
- Audit log operasi dan akses.
- Data minimization.
- Consent/authorization dan legal basis.
- Retention/deletion.
- Incident response.
- Security review dan test data leakage.

Jangan menampilkan API secret, password, token, NIK, atau data pribadi di browser, source control, atau log.

### Tahap 7 — Implementation roadmap
Susun roadmap:
- Phase 0: discovery, official access, compliance.
- Phase 1: Integration Foundation.
- Phase 2: PDDikti/Neo Feeder sandbox.
- Phase 3: SISTER sandbox.
- Phase 4: production readiness dan UAT.
- Phase 5: provider lain setelah akses diverifikasi.

Setiap fase harus berisi:
- Objective.
- Repository file/path yang akan dibuat atau diubah.
- Migration bila dibutuhkan.
- API route.
- Service/adapter/job.
- UI admin.
- Permission.
- Tests.
- Risiko.
- Dependencies.
- Acceptance criteria.
- Rollback strategy.

### Tahap 8 — Testing
Buat test plan:
- Unit tests mapping dan validation.
- Adapter contract tests.
- Sandbox integration tests.
- Authentication failure.
- Token expired / refresh.
- Timeout dan provider downtime.
- Retry dan idempotency.
- Duplicate data.
- Partial batch failure.
- Schema/API version change.
- Unauthorized role.
- Approval flow.
- Audit log.
- PII/secret masking.
- Reconciliation.
- Regression test untuk modul One Atma existing.

Jangan menguji write operation ke production tanpa izin tertulis dan rencana UAT.

### Tahap 9 — Deliverables
Hasilkan dokumen Markdown di repository, misalnya:
`docs/integrations/ONE_ATMA_NATIONAL_EDUCATION_INTEGRATION_RESEARCH.md`

Dokumen harus memuat:
1. Executive summary.
2. Official-source research.
3. Feasibility matrix.
4. Existing code audit.
5. Architecture proposal.
6. Provider/API documentation and access requirements.
7. Data mapping.
8. Security/privacy/compliance.
9. Roadmap.
10. Database/API/UI changes.
11. Testing strategy.
12. Risks and mitigations.
13. Acceptance criteria.
14. Open questions and list of official contacts/access prerequisites.
15. Source URLs and research date.

### Aturan kerja
- Fase pertama adalah audit dan riset, bukan langsung coding.
- Jangan mengklaim integrasi berhasil tanpa koneksi sandbox atau bukti provider yang valid.
- Jangan membuat endpoint provider palsu, payload berdasarkan tebakan, atau scraping tanpa izin.
- Jangan mengubah production database, mengirim data asli, atau menggunakan credential personal tanpa persetujuan.
- Jangan menghapus, mengganti, atau merombak modul existing.
- Jika dokumentasi atau akses belum tersedia, buat adapter contract, mock provider untuk testing, dan tandai bagian tersebut sebagai BLOCKED / NEEDS OFFICIAL ACCESS.
- Setelah laporan dan rencana selesai, tampilkan ringkasan temuan, gap, rekomendasi prioritas, serta daftar keputusan yang perlu disetujui pemilik proyek sebelum implementasi.

**Mulai dengan audit repository dan riset sumber resmi. Jangan langsung melakukan perubahan kode.**

---

## 13. Sumber referensi utama

1. PDDikti Portal — https://pddikti.kemdikbudristek.net/
2. PDDikti API / Standar Pelayanan Kementerian — https://kemdiktisaintek.go.id/wp-content/uploads/2022/11/SK-Standar-Pelayanan-Publik.pdf
3. Standar pelayanan Pusdatin 2025 — https://kemdiktisaintek.go.id/api/file/humas-production/services/2026/9/decree_file/a73bcdb0-194d-4375-9ace-8d4c44a6f7ef/SK_STANDAR_PELAYANAN_PUSDATIN_2025.pdf
4. SISTER API Cloud Guide — https://sister.kemdiktisaintek.go.id/panduan/detail/21829793658649
5. Permendiktisaintek No. 14 Tahun 2026 — https://peraturan.bpk.go.id/Details/359281/permendikti-saintek-no-14-tahun-2026-satu-data-pendidikan-tinggi-sains-dan-tekno
6. PDF Permendiktisaintek No. 14 Tahun 2026 — https://peraturan.bpk.go.id/Download/424808/Permendiktisaintek%20Nomor%2014%20Tahun%202026.pdf
7. Laporan Kinerja Pusdatin 2025 — https://www.kemdiktisaintek.go.id/api/file/humas-production/books/2026/8/pdfs/d2ae3837-384c-49a6-9e50-d16ae79ed3fe/Laporan_Kinerja_Pusdatin_Tahun_2025.pdf
8. Panduan Admin PDDikti/Feeder — https://pdti.umj.ac.id/storage/2024/02/USER-GUIDE-UX-FEEDER-PDDIKTI-Admin-PT.pdf
9. Materi integrasi SIAKAD/PMB dan Neo Feeder — https://lldikti1.kemdiktisaintek.go.id/a/perkuat-tata-kelola-pelaporan-pddikti-lldikti-wilayah-i-sukses-gelar-workshop-pddikti-dan-neo-feeder-bagi-pts
10. UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi — https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022

**Catatan:** Dokumen ini merupakan feasibility research berbasis sumber publik, bukan persetujuan akses resmi atau konfirmasi teknis dari Pusdatin, PDDikti, SISTER, SNPMB, atau Atma Jaya. Endpoint, scope, metode autentikasi, dan izin production wajib dikonfirmasi dari dokumentasi/akun resmi yang berlaku.
