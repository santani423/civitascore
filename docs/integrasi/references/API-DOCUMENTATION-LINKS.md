# Tautan Dokumentasi API per Provider

Terakhir diverifikasi: **20 Desember 2026**.

| Provider | Dokumentasi API | Versi | Auth | Sandbox | Production | Status |
|---|---|---|---|---|---|---|
| PDDikti — Neo Feeder | Panduan WS v2.2 (pihak ketiga), materi LLDIKTI VI 2026 (resmi) | ws-live2 | GetToken (username/password) → token | Tidak ada publik; instalasi non-produksi kampus | `http://[alamat-neo-feeder]:3003/ws/live2.php` (server kampus) | ACCESS_PENDING |
| SISTER | https://sister.kemdiktisaintek.go.id/panduan/detail/21829793658649 · https://sister-api.kemdikbud.go.id/ws.php/1.0#overview | 1.0 | POST /authorize (username, password, id_pengguna) → Bearer 60 menit | `https://sister-api.kemdikbud.go.id/ws-sandbox.php/1.0` | `https://sister-api.kemdikbud.go.id/ws.php/1.0` | ACCESS_PENDING |
| PDDikti API lintas instansi | Tidak dipublikasikan (diberikan setelah permohonan) | — | — | — | — | RESEARCH_REQUIRED |
| SINTA | Tidak ditemukan | — | — | — | — | RESEARCH_REQUIRED |
| SNPMB | Tidak ditemukan untuk PTS | — | — | — | — | RESEARCH_REQUIRED |
| SIMKATMAWA | Aplikasi, bukan API | — | — | — | — | PORTAL_ONLY |
| KIP Kuliah | Portal SIM KIP. Data via Neo Feeder. | — | — | — | — | PORTAL_ONLY |
| BAN-PT SAPTO | Portal. Data ditarik dari PDDikti. | — | — | — | — | PORTAL_ONLY |
| LAM | Tidak ditemukan | — | — | — | — | RESEARCH_REQUIRED |
| LLDIKTI III | Bukan penyedia API | — | — | — | — | NOT_SUPPORTED |
| SIVIL/PISN | Portal | — | — | — | — | PORTAL_ONLY |
| Dukcapil | Melalui PKS (tidak publik) | — | — | — | — | RESEARCH_REQUIRED |

## Ringkasan operasi terdokumentasi

**Neo Feeder:**
- Panggilan: GetToken, GetProfilPT, GetDictionary.
- Insert: InsertBiodataMahasiswa, InsertRiwayatPendidikanMahasiswa, InsertKurikulum, InsertMataKuliah, InsertKelasKuliah, InsertDosenPengajarKelasKuliah, InsertPesertaKelasKuliah, InsertPerkuliahanMahasiswa.
- Update dan baca: UpdateNilaiPerkuliahanKelas, GetListMahasiswa, GetListPenugasanDosen, GetCountMahasiswaLulusDO, GetDetailMahasiswaLulusDO.
- Referensi: GetProdi, GetSemester, GetAgama, GetStatusMahasiswa, GetJenisPendaftaran, GetJenisTinggal, GetAlatTransportasi, GetWilayah, GetJenisEvaluasi.

**SISTER:** POST /authorize, GET /referensi/sdm, plus kelompok data baca (lihat [06-SISTER-API](../06-SISTER-API.md)).

Daftar sumber lengkap: [OFFICIAL-SOURCES.md](OFFICIAL-SOURCES.md).
