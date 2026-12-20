# 03 — Data Mapping Center

Mapping menerjemahkan data One Atma menjadi payload provider. Semua mapping **dapat dikonfigurasi, berversi, dan diaudit**. Kode referensi nasional tidak ditulis di kode program. Kode tersebut ditarik dari provider dan disimpan sebagai value map.

## 1. Struktur aturan kolom

Tiap mapping (`integration_mappings`) memuat:

| Atribut | Keterangan |
|---|---|
| `provider_code`, `internal_entity`, `external_entity`, `operation_type` | Entitas One Atma → operasi provider (insert/update/read/link) |
| `version`, `status` | draft → active → retired. Hanya satu versi aktif per kombinasi. |
| `api_version` | Harus sama dengan versi API provider saat batch dibuat (galat `API_VERSION_MISMATCH`) |
| `key_fields` | Kolom yang mengidentifikasi record di provider (untuk update/link) |
| `external_id_field` | Kolom ID yang dikembalikan provider. Tanpa ID ini record tidak pernah SYNCED. |
| `source_reference`, `notes` | Sumber verifikasi kolom & catatan |
| `fields[]` | Aturan per kolom (di bawah) |

Aturan per kolom:

| Atribut | Keterangan |
|---|---|
| `internal_field` | Kolom dari entity source (kosong = konstanta/pengaturan) |
| `external_field` | Nama kolom provider |
| `data_type` | string, integer, decimal, date, boolean, uuid |
| `required` | Wajib terisi setelah transform |
| `transform` | Rantai transform dipisah `\|` (lihat §2) |
| `reference_code` | Code set untuk `value_map` |
| `validation` | Aturan validasi dari daftar aman (lihat §3) |
| `source_of_truth` | Sistem yang menjadi sumber kebenaran kolom ini |
| `privacy` | public, internal, personal, sensitive (lihat [13-PRIVACY-COMPLIANCE](13-PRIVACY-COMPLIANCE.md)) |
| `description` | Catatan |

## 2. Transform yang diizinkan

| Transform | Arti |
|---|---|
| `trim`, `upper`, `lower`, `digits` | Normalisasi teks |
| `null_if_empty` | String kosong → null (kolom null tidak dikirim) |
| `bool_int` | Boolean → 1/0 |
| `number:N` | Angka dengan N desimal |
| `date:FORMAT` | Format tanggal, mis. `date:Y-m-d` |
| `default:NILAI` / `constant:NILAI` | Nilai bawaan bila kosong / nilai tetap |
| `value_map` / `value_map:CODESET` | Nilai internal → kode provider |
| `external_ref:ENTITAS:OPERASI` | ID eksternal entitas induk yang sudah tersinkron (mis. `id_mahasiswa` dari hasil `InsertBiodataMahasiswa`) |
| `provider_setting:KUNCI` | Nilai dari pengaturan provider (mis. `id_perguruan_tinggi`) |

Transform lain ditolak saat menyimpan mapping. Tidak ada eksekusi kode bebas.

## 3. Validasi yang diizinkan

`string, numeric, integer, digits, digits_between, size, max, min, between, in, date, date_format, regex, email, alpha_num, alpha_dash, boolean, uuid, ulid`, digabung dengan `|`, mis. `string|max:100`.

## 4. Siklus hidup mapping

1. `integration:install` memasang **mapping bawaan sebagai DRAFT** (§6).
2. Integration Admin meninjau tiap kolom di Data Mapping Center terhadap dokumentasi resmi, lalu menekan **Bandingkan dengan kamus provider** (`GetDictionary` Neo Feeder) setelah koneksi terverifikasi.
3. **Pratinjau payload** atas data kampus tanpa mengirim apa pun. Kolom sensitif/pribadi disamarkan.
4. Pemegang `integration_mappings.approve` mengaktifkan versi. Versi aktif sebelumnya otomatis menjadi retired.
5. Mengubah mapping aktif membuat **versi draft baru**. Versi aktif tetap dipakai sampai versi baru diaktifkan.
6. Batch menyimpan versi mapping yang dipakai, sehingga riwayat dapat ditelusuri.

## 5. Data referensi & value map

Halaman `/integrasi/provider/:code/referensi`:
- **Tarik dari provider:** memanggil operasi referensi (mis. `GetProdi`) lewat backend, menyimpan nilainya ke `integration_reference_values` per environment, dan menghapus nilai yang sudah tidak ada di provider.
- **Value map:** memetakan setiap nilai internal ke kode provider. Pilihan hanya dari nilai yang ditarik dari provider, sehingga tidak ada pengetikan kode nasional secara manual.

Code set Neo Feeder:

| Code set | Operasi | Kolom nilai | Nilai internal |
|---|---|---|---|
| `study_program` | GetProdi | id_prodi | Program studi |
| `academic_term` | GetSemester | id_semester | Semester akademik |
| `religion` | GetAgama | id_agama | Agama |
| `student_status` | GetStatusMahasiswa | id_status_mahasiswa | Status mahasiswa |
| `registration_type` | GetJenisPendaftaran | id_jenis_daftar | Jalur masuk |
| `residence_type` | GetJenisTinggal | id_jenis_tinggal | orang_tua, wali, kos, asrama, panti, lainnya |
| `transportation` | GetAlatTransportasi | id_alat_transportasi | jalan_kaki, sepeda, motor, mobil, angkutan_umum, ojek, lainnya |
| `region` | GetWilayah | id_wilayah | Wilayah |
| `evaluation_type` | GetJenisEvaluasi | id_jenis_evaluasi | (ditentukan kampus) |
| `gender` (statis) | — | — | male → L, female → P (`*` = belum ada informasi), dari tabel InsertBiodataMahasiswa |

## 6. Mapping bawaan (semua DRAFT)

| Provider | Entitas → Operasi | Catatan penting |
|---|---|---|
| mock | student → `mock.student.upsert`, lecturer → `mock.lecturer.link` | Untuk pelatihan/UAT |
| Neo Feeder | student → `InsertBiodataMahasiswa` | Panjang kolom dari panduan v2.2. Kebutuhan khusus default 0. |
| Neo Feeder | student_registration → `InsertRiwayatPendidikanMahasiswa` | `id_perguruan_tinggi` dari pengaturan. Biaya masuk dari KEU `entry_fee`. |
| Neo Feeder | curriculum → `InsertKurikulum` | **Gap:** SKS wajib/pilihan belum ada |
| Neo Feeder | course → `InsertMataKuliah` | |
| Neo Feeder | class_section → `InsertKelasKuliah` | `id_matkul` via external_ref |
| Neo Feeder | class_lecturer → `InsertDosenPengajarKelasKuliah` | Butuh penautan dosen. **Gap:** rencana pertemuan. |
| Neo Feeder | krs_item → `InsertPesertaKelasKuliah` | |
| Neo Feeder | grade → `UpdateNilaiPerkuliahanKelas` | Skala huruf harus sesuai skala nilai prodi di Neo Feeder |
| Neo Feeder | student_term_activity → `InsertPerkuliahanMahasiswa` | IPS/IPK dari KHS. Biaya semester dari KEU `term_fee`. |
| Neo Feeder | lecturer → `GetListPenugasanDosen` (link) | NEEDS_VERIFICATION |
| Neo Feeder | student → `GetListMahasiswa` (read) | Verifikasi keberadaan berdasarkan NIM |
| SISTER | lecturer → `referensi/sdm` (link) | NIDN → id_sdm, NEEDS_VERIFICATION |

Urutan dependensi Neo Feeder: Biodata → Riwayat Pendidikan → (Kurikulum, Mata Kuliah) → Kelas → Penautan Dosen → Dosen Pengajar → Peserta Kelas → Nilai → AKM. Transform `external_ref` gagal validasi bila induknya belum tersinkron, sehingga urutan ini dijaga otomatis.

## 7. Source of truth

| Data | Sumber kebenaran |
|---|---|
| Akademik (mahasiswa, kelas, nilai, AKM) | One Atma (diteruskan ke Neo Feeder) |
| Kode referensi nasional | Provider (ditarik, tidak diedit) |
| ID eksternal (`id_mahasiswa`, `id_registrasi_mahasiswa`, `id_sdm`, dll.) | Provider |
| Data kepegawaian dosen di SISTER | SISTER (One Atma hanya menautkan dan membaca) |

Integration Layer tidak pernah menimpa data kampus dengan data provider, maupun sebaliknya, tanpa batch yang disetujui.
