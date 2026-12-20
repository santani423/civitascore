<?php

namespace Modules\Integration\Catalog;

use Modules\Integration\Adapters\Mock\MockProviderAdapter;
use Modules\Integration\Adapters\NeoFeeder\NeoFeederAdapter;
use Modules\Integration\Adapters\Sister\SisterAdapter;
use Modules\Integration\Enums\AccessStatus;
use Modules\Integration\Enums\CapabilityVerification;
use Modules\Integration\Enums\CredentialType;
use Modules\Integration\Enums\OperationType;

/**
 * Katalog provider nasional — SATU-SATUNYA tempat fakta hasil riset
 * (docs/integrasi/01, references/*) dituangkan ke kode: URL dokumentasi,
 * versi, metode autentikasi, kapabilitas beserta tingkat verifikasinya.
 *
 * Aturan:
 * - Kapabilitas hanya dicantumkan bila nama fungsi/endpoint muncul di
 *   sumber yang dikutip pada `source`. Yang tidak ditemukan ditandai
 *   RESEARCH_REQUIRED dan diblokir oleh SyncEngine.
 * - Kode referensi nasional (agama, status mahasiswa, id_prodi, ...) TIDAK
 *   ada di sini: ditarik dari provider (`reference_sets`) lalu dipetakan
 *   di tabel integration_value_maps.
 * - `last_verified` = tanggal riset sumber; perbarui saat diverifikasi ulang.
 */
final class ProviderCatalog
{
    public const LAST_VERIFIED = '2026-12-20';

    private const WS_GUIDE = 'Buku Petunjuk Web Service Feeder PDDIKTI Versi 2.2 (2020)';

    private const LLDIKTI6_2026 = 'Materi LLDIKTI Wilayah VI "Neo Feeder & PDDikti" (Okt 2026), bagian Web Service Neo Feeder';

    private const SISTER_GUIDE = 'Panduan "Informasi API SISTER (Versi Cloud)" sister.kemdiktisaintek.go.id';

    /** @return array<string, array<string, mixed>> */
    public static function all(): array
    {
        return [
            'mock' => [
                'code' => 'mock',
                'name' => 'Mock Provider (simulasi)',
                'agency' => 'Internal One Atma — bukan sistem nasional',
                'category' => 'testing',
                'description' => 'Penyedia simulasi untuk pelatihan operator, UAT alur kerja, dan pengujian otomatis. Tidak pernah mengirim data ke luar server. Hasilnya berstatus MOCK TESTED, bukan bukti koneksi resmi.',
                'adapter' => MockProviderAdapter::class,
                'default_access_status' => AccessStatus::AccessGranted,
                'api_version' => 'mock-1',
                'credential_types' => [CredentialType::ApiKey],
                'credential_fields' => ['api_key'],
                'environments' => [
                    'sandbox' => ['base_url' => 'mock://local', 'note' => 'Selalu lokal.'],
                    'production' => ['base_url' => null, 'note' => 'Mock tidak memiliki production.'],
                ],
                'sandbox_only' => true,
                'token_ttl_minutes' => null,
                'allows_private_http' => false,
                'capabilities' => [
                    self::cap('student', 'mock.student.upsert', OperationType::Insert, CapabilityVerification::Documented, 'mock_id', 'Mahasiswa (simulasi)', 'Simulasi internal'),
                    self::cap('lecturer', 'mock.lecturer.link', OperationType::Link, CapabilityVerification::Documented, 'mock_id', 'Pencocokan dosen (simulasi)', 'Simulasi internal'),
                ],
                'reference_sets' => [],
                'docs' => [],
                'access_requirements' => ['Tidak ada — hanya untuk uji internal.'],
                'checklist' => ['Aktifkan provider', 'Simpan API key dummy (bukan kredensial nyata)', 'Uji koneksi', 'Aktifkan mapping mock', 'Buat batch uji'],
            ],

            'pddikti_neo_feeder' => [
                'code' => 'pddikti_neo_feeder',
                'name' => 'PDDikti — Neo Feeder (Web Service)',
                'agency' => 'Pusdatin Kemendiktisaintek / PDDikti',
                'category' => 'reporting',
                'description' => 'Jalur resmi pelaporan data akademik ke PDDikti. Neo Feeder terpasang di server kampus (satu instalasi per kode PT); SIAKAD mengirim data lewat Web Service JSON ke Neo Feeder lokal, lalu operator menyinkronkan Neo Feeder ke PDDikti pusat selama periode pelaporan dibuka.',
                'adapter' => NeoFeederAdapter::class,
                'default_access_status' => AccessStatus::AccessPending,
                // Versi WS yang dokumennya tersedia teksnya; versi Neo Feeder terpasang wajib dicatat saat aktivasi.
                'api_version' => 'ws-live2',
                'credential_types' => [CredentialType::WsUsernamePassword],
                'credential_fields' => ['username', 'password'],
                'environments' => [
                    'sandbox' => ['base_url' => null, 'note' => 'Tidak ada sandbox publik yang terdokumentasi. Gunakan instalasi Neo Feeder non-produksi milik kampus (bila ada) atau Mock Provider.'],
                    'production' => ['base_url' => 'http://[alamat-neo-feeder]:3003/ws/live2.php', 'note' => 'Format dari materi LLDIKTI VI 2026 — ganti dengan alamat server Neo Feeder kampus. Panduan WS v2.2 (2020) memakai port 8082.'],
                ],
                'sandbox_only' => false,
                'token_ttl_minutes' => null,
                // Neo Feeder berjalan di jaringan kampus via HTTP (sesuai materi resmi); hanya host privat yang diizinkan tanpa TLS.
                'allows_private_http' => true,
                'protocol' => [
                    'transport' => 'POST raw JSON ke satu URL; fungsi dipilih lewat field "act".',
                    'auth' => '{"act":"GetToken","username":"...","password":"..."} → data.token',
                    'envelope' => '{"error_code":0,"error_desc":"","data":...}; error_code 0 = sukses.',
                    'read' => 'act + token + filter, order, limit, offset',
                    'insert' => 'act + token + record',
                    'update' => 'act + token + key + record',
                    'dictionary' => 'GetDictionary {"fungsi": "<nama fungsi>"} menjelaskan kolom, kolom wajib, dan kunci.',
                ],
                'capabilities' => [
                    self::cap('student', 'InsertBiodataMahasiswa', OperationType::Insert, CapabilityVerification::Documented, 'id_mahasiswa', 'Biodata mahasiswa', self::WS_GUIDE.' §3.8'),
                    self::cap('student_registration', 'InsertRiwayatPendidikanMahasiswa', OperationType::Insert, CapabilityVerification::Documented, 'id_registrasi_mahasiswa', 'Riwayat pendidikan (registrasi) mahasiswa', self::WS_GUIDE.' §3.13'),
                    self::cap('curriculum', 'InsertKurikulum', OperationType::Insert, CapabilityVerification::Documented, 'id_kurikulum', 'Kurikulum', self::WS_GUIDE.' §3.95'),
                    self::cap('course', 'InsertMataKuliah', OperationType::Insert, CapabilityVerification::Documented, 'id_matkul', 'Mata kuliah', self::WS_GUIDE.' §3.39'),
                    self::cap('class_section', 'InsertKelasKuliah', OperationType::Insert, CapabilityVerification::Documented, 'id_kelas_kuliah', 'Kelas kuliah', self::WS_GUIDE.' §3.113'),
                    self::cap('class_lecturer', 'InsertDosenPengajarKelasKuliah', OperationType::Insert, CapabilityVerification::Documented, 'id_aktivitas_mengajar', 'Dosen pengajar kelas', self::WS_GUIDE.' §3.117'),
                    self::cap('krs_item', 'InsertPesertaKelasKuliah', OperationType::Insert, CapabilityVerification::Documented, null, 'Peserta kelas (KRS)', self::WS_GUIDE.' §3.122; '.self::LLDIKTI6_2026, ['id_kelas_kuliah', 'id_registrasi_mahasiswa']),
                    self::cap('grade', 'UpdateNilaiPerkuliahanKelas', OperationType::Update, CapabilityVerification::Documented, null, 'Nilai perkuliahan', self::WS_GUIDE.' §3.126', ['id_registrasi_mahasiswa', 'id_kelas_kuliah']),
                    self::cap('student_term_activity', 'InsertPerkuliahanMahasiswa', OperationType::Insert, CapabilityVerification::Documented, null, 'Aktivitas Kuliah Mahasiswa (AKM)', self::WS_GUIDE.' §3.129', ['id_semester', 'id_registrasi_mahasiswa']),
                    self::cap('lecturer', 'GetListPenugasanDosen', OperationType::Link, CapabilityVerification::NeedsVerification, 'id_registrasi_dosen', 'Pencocokan penugasan dosen (id_registrasi_dosen)', self::WS_GUIDE.' §3.28 — nama kolom filter tidak tercantum di teks; verifikasi dengan GetDictionary.'),
                    self::cap('student', 'GetListMahasiswa', OperationType::Read, CapabilityVerification::Documented, 'id_mahasiswa', 'Daftar mahasiswa (rekonsiliasi)', self::WS_GUIDE.' §3.6'),
                    self::cap('graduation', 'InsertMahasiswaLulusDO', OperationType::Insert, CapabilityVerification::ResearchRequired, null, 'Mahasiswa lulus / DO', 'Fungsi Insert tidak ditemukan di teks sumber; yang terdokumentasi hanya GetCountMahasiswaLulusDO (WS v2.2 §3.160) dan GetDetailMahasiswaLulusDO (LLDIKTI VI 2026). Panggil GetDictionary di instalasi kampus untuk memastikan nama fungsi.'),
                ],
                // Kode referensi ditarik dari provider; `value_field` = kolom yang dipakai fungsi Insert (terdokumentasi).
                'reference_sets' => [
                    'study_program' => ['operation' => 'GetProdi', 'value_field' => 'id_prodi', 'internal_source' => 'study_program', 'source' => self::WS_GUIDE.' §3.3'],
                    'academic_term' => ['operation' => 'GetSemester', 'value_field' => 'id_semester', 'internal_source' => 'academic_term', 'source' => self::WS_GUIDE.' §3.80'],
                    'religion' => ['operation' => 'GetAgama', 'value_field' => 'id_agama', 'internal_source' => 'religion', 'source' => self::WS_GUIDE.' §3.60'],
                    'student_status' => ['operation' => 'GetStatusMahasiswa', 'value_field' => 'id_status_mahasiswa', 'internal_source' => 'student_status', 'source' => self::WS_GUIDE.' §3.83'],
                    'registration_type' => ['operation' => 'GetJenisPendaftaran', 'value_field' => 'id_jenis_daftar', 'internal_source' => 'admission_path', 'source' => self::WS_GUIDE.' §3.68'],
                    'residence_type' => ['operation' => 'GetJenisTinggal', 'value_field' => 'id_jenis_tinggal', 'internal_source' => 'residence_type', 'source' => self::WS_GUIDE.' §3.71'],
                    'transportation' => ['operation' => 'GetAlatTransportasi', 'value_field' => 'id_alat_transportasi', 'internal_source' => 'transportation', 'source' => self::WS_GUIDE.' (tabel InsertBiodataMahasiswa: id_alat_transportasi → GetAlatTransportasi)'],
                    'region' => ['operation' => 'GetWilayah', 'value_field' => 'id_wilayah', 'internal_source' => 'region', 'source' => self::WS_GUIDE.' §3.85'],
                    'evaluation_type' => ['operation' => 'GetJenisEvaluasi', 'value_field' => 'id_jenis_evaluasi', 'internal_source' => null, 'source' => self::WS_GUIDE.' §3.65'],
                ],
                // Kode tetap yang tertulis di tabel field panduan (bukan hasil Get*): disimpan di sini saja.
                'static_code_sets' => [
                    'gender' => ['internal_source' => 'gender', 'values' => ['L' => 'Laki-laki', 'P' => 'Perempuan', '*' => 'Belum ada informasi'], 'source' => self::WS_GUIDE.' (InsertBiodataMahasiswa.jenis_kelamin)'],
                ],
                'docs' => [
                    self::doc('Portal PDDikti', 'https://pddikti.kemdiktisaintek.go.id/', true),
                    self::doc('Laporan Kinerja Pusdatin Tahun 2025', 'https://www.kemdiktisaintek.go.id/api/file/humas-production/books/2026/8/pdfs/d2ae3837-384c-49a6-9e50-d16ae79ed3fe/Laporan_Kinerja_Pusdatin_Tahun_2025.pdf', true),
                    self::doc('Materi LLDIKTI VI: Neo Feeder & PDDikti (Okt 2026) — Web Service Neo Feeder', 'https://lldikti6.id/wp-content/uploads/2026/10/Neo-Feeder-PDDikti-Ghufron-1.pdf', true),
                    self::doc('Buku Petunjuk Web Service Feeder PDDIKTI v2.2 (salinan yang dihosting kampus pihak ketiga)', 'https://stk.uss.ac.id/wp-content/uploads/2020/12/User-Guide-WS-2-Feeder-PDDIKTI-07-12-2020.pdf', false),
                ],
                'access_requirements' => [
                    'Akun master PDDikti institusi (registrasi di pddikti-admin, dipegang pengelola yang ditugaskan pimpinan).',
                    'Neo Feeder terpasang di server kampus untuk kode PT Atma Jaya dan dapat dijangkau server One Atma (port web service terbuka hanya untuk jaringan internal).',
                    'Akun Neo Feeder untuk web service dari operator PDDikti kampus.',
                    'Persetujuan pemilik data (Wakil Rektor/BAA) untuk pengiriman data akademik.',
                ],
                'checklist' => [
                    'Catat versi Neo Feeder terpasang dan alamat web service',
                    'Simpan kredensial akun Neo Feeder (username/password)',
                    'Uji koneksi (GetToken + GetProfilPT)',
                    'Tarik referensi: GetProdi, GetSemester, GetAgama, GetStatusMahasiswa, GetJenisPendaftaran',
                    'Petakan program studi, semester, dan kode referensi',
                    'Verifikasi kolom tiap mapping dengan GetDictionary lalu aktifkan mapping',
                    'Uji batch kecil di instalasi non-produksi / Mock, lalu UAT operator',
                ],
            ],

            'sister' => [
                'code' => 'sister',
                'name' => 'SISTER Cloud API (Dosen & Tridharma)',
                'agency' => 'Kemendiktisaintek',
                'category' => 'lecturer',
                'description' => 'API SISTER versi cloud untuk perguruan tinggi yang memiliki sistem kepegawaian/kampus sendiri: data kepegawaian, Tridharma, publikasi, jabatan, sertifikasi dosen, sertifikasi profesi.',
                'adapter' => SisterAdapter::class,
                'default_access_status' => AccessStatus::AccessPending,
                'api_version' => '1.0',
                'credential_types' => [CredentialType::WsUsernamePassword],
                'credential_fields' => ['username', 'password', 'id_pengguna'],
                'environments' => [
                    'sandbox' => ['base_url' => 'https://sister-api.kemdikbud.go.id/ws-sandbox.php/1.0', 'note' => 'Dari panduan resmi (tanpa skema; https diasumsikan — verifikasi).'],
                    'production' => ['base_url' => 'https://sister-api.kemdikbud.go.id/ws.php/1.0', 'note' => 'Dari panduan resmi (tanpa skema; https diasumsikan — verifikasi).'],
                ],
                'sandbox_only' => false,
                // Panduan: "token dapat digunakan selama 60 menit".
                'token_ttl_minutes' => 60,
                'allows_private_http' => false,
                'protocol' => [
                    'auth' => 'POST /authorize dengan JSON {username, password, id_pengguna} (kredensial dari menu "Kredensial API" role SISTER WS-Basic).',
                    'token' => 'Header Authorization: "Bearer <token>"; berlaku 60 menit; minta token baru per sesi.',
                    'token_field' => 'Nama field token di respons tidak tercantum di teks panduan (contoh berupa gambar). Default "token"; ubah lewat setting auth_token_path bila sandbox berbeda.',
                    'lookup' => 'GET /referensi/sdm dengan salah satu parameter id_sp, nama, nidn, nip → id_sdm (parameter utama endpoint lain).',
                ],
                'capabilities' => [
                    self::cap('lecturer', 'referensi/sdm', OperationType::Link, CapabilityVerification::NeedsVerification, 'id_sdm', 'Pencocokan dosen → id_sdm', self::SISTER_GUIDE.' (Tahapan 2). Letak parameter (query) dan bentuk respons belum terverifikasi.'),
                    ...self::sisterReads(),
                    self::cap('lecturer', 'sister.write', OperationType::Insert, CapabilityVerification::ResearchRequired, null, 'Tambah/ubah data dosen (kepegawaian, Tridharma, publikasi, jabatan, sertifikasi)', 'Panduan menyatakan data "dapat dilihat, ditambahkan, dan diubah", tetapi metode, path tulis, dan payload tidak tercantum di teks panduan; referensi https://sister-api.kemdikbud.go.id/ws.php/1.0 wajib diperiksa.'),
                ],
                'reference_sets' => [],
                'docs' => [
                    self::doc('Informasi API SISTER (Versi Cloud)', 'https://sister.kemdiktisaintek.go.id/panduan/detail/21829793658649', true),
                    self::doc('SISTER API Reference v1.0 (overview)', 'https://sister-api.kemdikbud.go.id/ws.php/1.0#overview', true),
                ],
                'access_requirements' => [
                    'Admin PT menambahkan pengguna dengan role "Sister WS Basic" di Manajemen Akses SISTER.',
                    'Masuk sebagai role SISTER WS-Basic → menu Kredensial API → salin username, password, id_pengguna.',
                    'Bantuan integrasi: surat ke Datin (sesuai panduan); kendala: Pusat Bantuan SISTER.',
                ],
                'checklist' => [
                    'Minta role SISTER WS-Basic dari Admin PT',
                    'Simpan kredensial sandbox (username, password, id_pengguna)',
                    'Uji koneksi sandbox (POST /authorize)',
                    'Verifikasi nama field token & bentuk respons /referensi/sdm di sandbox',
                    'Jalankan pencocokan dosen (NIDN → id_sdm) di sandbox',
                    'Ulangi untuk production setelah persetujuan',
                ],
            ],

            'pddikti_api' => self::pending('pddikti_api', 'PDDikti — Akses Data via API (lintas instansi)', 'Pusdatin Kemendiktisaintek', AccessStatus::ResearchRequired,
                'Layanan "Permohonan Akses Data By Application Programming Interface (API)" tercantum dalam standar pelayanan kementerian. Spesifikasi teknis tidak dipublikasikan; diberikan setelah permohonan disetujui.',
                [self::doc('SK Standar Pelayanan Publik Ditjen Dikti (2022)', 'https://dikti.kemdikbud.go.id/wp-content/uploads/2022/11/SK-Standar-Pelayanan-Publik.pdf', true),
                    self::doc('Standar Pelayanan Kemdiktisaintek', 'https://kemdiktisaintek.go.id/id', true)],
                ['Surat permohonan pimpinan, tujuan pemanfaatan, rincian kebutuhan data.', 'Konfirmasi SLA & prosedur terbaru ke ULT (ult@kemdiktisaintek.go.id / 126).']),

            'sinta' => self::pending('sinta', 'SINTA', 'Kemendiktisaintek', AccessStatus::ResearchRequired,
                'Tidak ditemukan dokumentasi API resmi SINTA untuk integrasi kampus. Pemutakhiran data dilakukan lewat dashboard SINTA sesuai manual. Jangan scraping.',
                [self::doc('SINTA', 'https://sinta.kemdiktisaintek.go.id/', true),
                    self::doc('Pengumuman Pemutakhiran Data SINTA', 'https://kemdiktisaintek.go.id/announcement/article/perpanjangan-batas-waktu-pemutakhiran-data-pada-sinta', true)],
                ['Konfirmasi ke helpdesk SINTA (hdsinta@kemdiktisaintek.go.id) apakah tersedia API institusi.']),

            'snpmb' => self::pending('snpmb', 'SNPMB (Seleksi Nasional)', 'BPPP Kemendiktisaintek / Panitia SNPMB', AccessStatus::ResearchRequired,
                'Tidak ditemukan spesifikasi integrasi SNPMB untuk perguruan tinggi, khususnya PTS. PMB internal One Atma tetap terpisah dari seleksi nasional.',
                [self::doc('Helpdesk SNPMB', 'https://halo.snpmb.id/', true)],
                ['Konfirmasi peran PTS dan mekanisme data resmi ke panitia SNPMB.']),

            'simkatmawa' => self::pending('simkatmawa', 'SIMKATMAWA / SIMBELMAWA (Kemahasiswaan)', 'Ditjen Dikti — Belmawa', AccessStatus::PortalOnly,
                'Sumber resmi yang ditemukan menyebut SIMKATMAWA (bukan SIMBELMAWA) sebagai aplikasi pelaporan prestasi mahasiswa dan feeder Dashboard IKU PDDikti. Pelaporan lewat aplikasi; tidak ditemukan API.',
                [self::doc('Panduan SIMKATMAWA IKU', 'https://kemdiktisaintek.go.id/announcement/article/panduan-simkatmawa-iku', true),
                    self::doc('Pelaporan Dokumen SIMKATMAWA', 'https://kemdiktisaintek.go.id/en/announcement/article/pelaporan-dokumen-simkatmawa', true)],
                ['Pastikan nama sistem yang dimaksud (SIMBELMAWA vs SIMKATMAWA) ke Belmawa.']),

            'kip_kuliah' => self::pending('kip_kuliah', 'KIP Kuliah (SIM KIP Kuliah)', 'Puslapdik Kemendiktisaintek', AccessStatus::PortalOnly,
                'Alur penerima baru: daftar di SIM KIP Kuliah → seleksi PT → dilaporkan ke PDDikti via Neo Feeder → sinkronisasi PDDikti → penetapan di SIM KIP. Kontribusi One Atma = data mahasiswa yang benar di Neo Feeder; tidak ada API KIP yang ditemukan.',
                [self::doc('Materi LLDIKTI VI: Neo Feeder & PDDikti (hlm. 43)', 'https://lldikti6.id/wp-content/uploads/2026/10/Neo-Feeder-PDDikti-Ghufron-1.pdf', true)],
                ['Operator KIP kampus menggunakan portal SIM KIP Kuliah.']),

            'banpt' => self::pending('banpt', 'BAN-PT (SAPTO)', 'BAN-PT', AccessStatus::PortalOnly,
                'SAPTO menarik data kuantitatif dari PDDikti lewat tombol "Sinkronisasi Data". Tidak ditemukan API untuk kampus; kualitas data PDDikti (dari Neo Feeder) menentukan data akreditasi.',
                [self::doc('BAN-PT', 'https://www.banpt.or.id/', true),
                    self::doc('Pengajuan Akun SAPTO 2', 'https://www.banpt.or.id/wp-content/uploads/2025/09/Pengajuan-Akun-SAPTO-2.pdf', true)],
                ['Akun SAPTO 2 institusi.']),

            'lam' => self::pending('lam', 'LAM (Lembaga Akreditasi Mandiri)', 'LAM terkait program studi', AccessStatus::ResearchRequired,
                'Tidak ditemukan API LAM yang terdokumentasi. Mekanisme berbeda per LAM.',
                [], ['Identifikasi LAM untuk tiap prodi Atma Jaya dan tanyakan mekanisme pertukaran data.']),

            'lldikti' => self::pending('lldikti', 'LLDIKTI Wilayah III', 'LLDIKTI (unit kementerian)', AccessStatus::NotSupported,
                'LLDIKTI adalah pembina dan kanal konsultasi/pelaporan regional, bukan penyedia API data. Dicatat untuk kontak dan verifikasi proses.',
                [self::doc('LLDIKTI Wilayah III', 'https://lldikti3.kemdiktisaintek.go.id/', true)], []),

            'sivil' => self::pending('sivil', 'SIVIL / PISN (Verifikasi & Penomoran Ijazah)', 'Ditjen Dikti', AccessStatus::PortalOnly,
                'Nomor ijazah nasional dibangkitkan lewat PISN dari data PDDikti; verifikasi publik lewat laman SIVIL. Tidak ada API verifikasi untuk kampus yang ditemukan. One Atma tidak boleh membuat klaim verifikasi sendiri.',
                [self::doc('SE Dirjen Dikti No. 7/2020 — PIN & SIVIL', 'https://kemdiktisaintek.go.id/announcement/article/surat-edaran-nomor-7-tahun-2020-tentang-penerapan-nomor-ijazah-nasional-dan-sistem-verifikasi-ijazah-secara-elektronik', true),
                    self::doc('Paparan Kebijakan PISN (LLDIKTI III, 2024)', 'https://lldikti3.kemdikbud.go.id/wp-content/uploads/2024/12/Paparan-Kebijakan-PISN.pdf', true)],
                ['Mahasiswa lulus harus dilaporkan lengkap di Neo Feeder sebelum PISN dapat dibangkitkan.']),

            'dukcapil' => self::pending('dukcapil', 'Dukcapil (Verifikasi NIK)', 'Ditjen Dukcapil Kemendagri', AccessStatus::ResearchRequired,
                'Hak akses data kependudukan memerlukan perjanjian kerja sama (PKS) dengan Ditjen Dukcapil (Permendagri 102/2019 jo. 17/2023); aksesnya berupa verifikasi, bukan pengambilan data. Hanya diaktifkan bila ada dasar hukum, PKS, dan DPIA.',
                [self::doc('Permendagri 102/2019', 'https://peraturan.go.id/files/bn1611-2019.pdf', true),
                    self::doc('Permendagri 17/2023', 'https://peraturan.go.id/files/permendagri-no-17-tahun-2023.pdf', true)],
                ['PKS dengan Ditjen Dukcapil ditandatangani pejabat berwenang.', 'Penilaian dampak pelindungan data (UU 27/2022).']),
        ];
    }

    /** @return array<string, mixed>|null */
    public static function find(string $code): ?array
    {
        return self::all()[$code] ?? null;
    }

    /** @return array<string, mixed> */
    public static function get(string $code): array
    {
        return self::find($code) ?? throw new \InvalidArgumentException("Provider '{$code}' tidak dikenal.");
    }

    /** @return array<int, string> */
    public static function codes(): array
    {
        return array_keys(self::all());
    }

    /**
     * @return array<string, mixed>|null kapabilitas untuk entitas + operasi eksternal
     */
    public static function capability(string $providerCode, string $internalEntity, string $externalEntity): ?array
    {
        foreach (self::find($providerCode)['capabilities'] ?? [] as $capability) {
            if ($capability['internal_entity'] === $internalEntity && $capability['external_entity'] === $externalEntity) {
                return $capability;
            }
        }

        return null;
    }

    /** @return array<string, mixed> */
    private static function cap(string $entity, string $operation, OperationType $type, CapabilityVerification $verification, ?string $externalIdField, string $label, string $source, array $keyFields = []): array
    {
        return [
            'internal_entity' => $entity,
            'external_entity' => $operation,
            'operation_type' => $type,
            'verification' => $verification,
            'external_id_field' => $externalIdField,
            'key_fields' => $keyFields,
            'label' => $label,
            'source' => $source,
        ];
    }

    /** @return array{title: string, url: string, official: bool} */
    private static function doc(string $title, string $url, bool $official): array
    {
        return ['title' => $title, 'url' => $url, 'official' => $official];
    }

    /**
     * Provider tanpa adapter (akses belum ada / portal saja / tidak didukung).
     *
     * @param  array<int, array<string, mixed>>  $docs
     * @param  array<int, string>  $requirements
     * @return array<string, mixed>
     */
    private static function pending(string $code, string $name, string $agency, AccessStatus $status, string $description, array $docs, array $requirements): array
    {
        return [
            'code' => $code,
            'name' => $name,
            'agency' => $agency,
            'category' => 'registry',
            'description' => $description,
            'adapter' => null,
            'default_access_status' => $status,
            'api_version' => null,
            'credential_types' => [],
            'credential_fields' => [],
            'environments' => [],
            'sandbox_only' => false,
            'token_ttl_minutes' => null,
            'allows_private_http' => false,
            'capabilities' => [],
            'reference_sets' => [],
            'docs' => $docs,
            'access_requirements' => $requirements,
            'checklist' => ['Lengkapi riset & konfirmasi resmi (docs/integrasi/07, 15)', 'Dapatkan dokumentasi API dan akses resmi', 'Implementasikan adapter + test kontrak sebelum mengaktifkan'],
        ];
    }

    /**
     * 34 resource baca yang ditautkan panduan SISTER (Tahapan 2). Parameter
     * dan respons tidak tercantum di teks panduan → NEEDS_VERIFICATION.
     *
     * @return array<int, array<string, mixed>>
     */
    private static function sisterReads(): array
    {
        $resources = [
            'dokumen' => 'Dokumen', 'data_pribadi/ajuan' => 'Data pokok', 'inpassing' => 'Inpassing', 'jabatan_fungsional' => 'Jabatan fungsional',
            'kepangkatan' => 'Kepangkatan', 'penugasan' => 'Penugasan', 'pengajaran' => 'Pengajaran', 'bimbingan_mahasiswa' => 'Bimbingan mahasiswa',
            'pengujian_mahasiswa' => 'Pengujian mahasiswa', 'detasering' => 'Detasering', 'orasi_ilmiah' => 'Orasi ilmiah', 'bahan_ajar' => 'Bahan ajar',
            'bimbing_dosen' => 'Bimbing dosen', 'tugas_tambahan' => 'Tugas tambahan', 'penelitian' => 'Penelitian', 'publikasi' => 'Publikasi',
            'kekayaan_intelektual' => 'Kekayaan intelektual', 'pengabdian' => 'Pengabdian', 'pembicara' => 'Pembicara', 'jabatan_struktural' => 'Jabatan struktural',
            'anggota_profesi' => 'Anggota profesi', 'pengelola_jurnal' => 'Pengelola jurnal', 'penghargaan' => 'Penghargaan', 'visiting_scientist' => 'Visiting scientist',
            'penunjang_lain' => 'Penunjang lain', 'pendidikan_formal' => 'Pendidikan formal', 'diklat' => 'Diklat', 'riwayat_pekerjaan' => 'Riwayat pekerjaan',
            'sertifikasi_profesi' => 'Sertifikasi profesi', 'sertifikasi_dosen' => 'Sertifikasi dosen', 'beasiswa' => 'Beasiswa', 'kesejahteraan' => 'Kesejahteraan',
            'tunjangan' => 'Tunjangan',
        ];

        return array_map(
            fn (string $path, string $label) => self::cap('lecturer', $path, OperationType::Read, CapabilityVerification::NeedsVerification, null, "Baca: {$label}", self::SISTER_GUIDE.' (Tahapan 2, tautan GET).'),
            array_keys($resources),
            $resources,
        );
    }
}
