<?php

namespace Modules\Integration\Services;

use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationValueMap;
use Modules\Integration\Sources\EntitySourceRegistry;

/**
 * Mapping awal (DRAFT) berdasarkan nama & panjang kolom yang tertulis di
 * Buku Petunjuk Web Service Feeder v2.2 dan panduan API SISTER. Semua
 * dibuat DRAFT: Integration Admin wajib meninjau terhadap versi Neo Feeder
 * yang terpasang (GetDictionary) sebelum mengaktifkan.
 *
 * Kolom yang sumber datanya belum ada di One Atma tetap dicantumkan
 * (required) supaya kekurangannya terlihat saat validasi — bukan diisi
 * nilai karangan.
 */
class DefaultMappings
{
    private const NF = 'pddikti_neo_feeder';

    public function __construct(private readonly EntitySourceRegistry $sources) {}

    /** @return array{mappings: int, value_maps: int} */
    public function install(): array
    {
        $created = 0;

        foreach ($this->definitions() as $definition) {
            $exists = IntegrationMapping::query()->where('provider_code', $definition['provider_code'])
                ->where('internal_entity', $definition['internal_entity'])->where('external_entity', $definition['external_entity'])->exists();

            if ($exists) {
                continue;
            }

            $capability = ProviderCatalog::capability($definition['provider_code'], $definition['internal_entity'], $definition['external_entity']);

            if ($capability === null) {
                continue;
            }

            $module = $this->sources->get($definition['internal_entity'])->module();

            IntegrationMapping::create([
                'provider_code' => $definition['provider_code'],
                'internal_entity' => $definition['internal_entity'],
                'external_entity' => $definition['external_entity'],
                'operation_type' => $capability['operation_type'],
                'version' => 1,
                'status' => MappingStatus::Draft,
                'api_version' => ProviderCatalog::get($definition['provider_code'])['api_version'],
                'external_id_field' => $capability['external_id_field'],
                'key_fields' => $capability['key_fields'],
                'fields' => array_map(fn (array $rule) => $rule + ['source_of_truth' => $module], $definition['fields']),
                'notes' => $definition['notes'] ?? null,
                'source_reference' => $capability['source'],
            ]);
            $created++;
        }

        return ['mappings' => $created, 'value_maps' => $this->installStaticValueMaps()];
    }

    /** Value map untuk kode tetap yang tertulis di panduan (mis. jenis_kelamin L/P). */
    private function installStaticValueMaps(): int
    {
        $pairs = [self::NF => ['gender' => ['male' => 'L', 'female' => 'P']]];
        $created = 0;

        foreach ($pairs as $provider => $sets) {
            $static = ProviderCatalog::find($provider)['static_code_sets'] ?? [];

            foreach ($sets as $codeSet => $map) {
                foreach ($map as $internal => $external) {
                    $model = IntegrationValueMap::query()->firstOrCreate(
                        ['provider_code' => $provider, 'code_set' => $codeSet, 'internal_value' => $internal],
                        ['external_value' => $external, 'external_label' => $static[$codeSet]['values'][$external] ?? null, 'is_active' => true, 'notes' => $static[$codeSet]['source'] ?? null],
                    );
                    $created += $model->wasRecentlyCreated ? 1 : 0;
                }
            }
        }

        return $created;
    }

    /** @return array<int, array<string, mixed>> */
    public function definitions(): array
    {
        $refStudent = 'external_ref:student:InsertBiodataMahasiswa';
        $refRegistration = 'external_ref:student_registration:InsertRiwayatPendidikanMahasiswa';
        $refClass = 'external_ref:class_section:InsertKelasKuliah';

        return [
            // ---------------- Mock (uji alur, tidak keluar server) ----------------
            ['provider_code' => 'mock', 'internal_entity' => 'student', 'external_entity' => 'mock.student.upsert', 'fields' => [
                self::r('nim', 'nim', true, 'trim', 'string|max:20', 'personal'),
                self::r('name', 'nama', true, 'trim', 'string|max:100', 'personal'),
                self::r('nik', 'nik', false, 'digits', 'digits:16', 'sensitive'),
                self::r('gender', 'jenis_kelamin', false, 'upper', 'string|max:10', 'personal'),
            ]],
            ['provider_code' => 'mock', 'internal_entity' => 'lecturer', 'external_entity' => 'mock.lecturer.link', 'fields' => [
                self::r('nidn', 'nidn', true, 'digits', 'string|max:20', 'personal'),
            ]],

            // ---------------- PDDikti Neo Feeder (WS v2.2) ----------------
            ['provider_code' => self::NF, 'internal_entity' => 'student', 'external_entity' => 'InsertBiodataMahasiswa', 'notes' => 'Panjang kolom dari tabel InsertBiodataMahasiswa (WS v2.2). Kebutuhan khusus default 0 sesuai panduan; One Atma belum mengumpulkan data kebutuhan khusus.', 'fields' => [
                self::r('name', 'nama_mahasiswa', true, 'trim', 'string|max:100', 'personal'),
                self::r('gender', 'jenis_kelamin', true, 'value_map', 'in:L,P,*', 'personal', reference: 'gender'),
                self::r('birth_place', 'tempat_lahir', true, 'trim', 'string|max:32', 'personal'),
                self::r('birth_date', 'tanggal_lahir', true, 'date:Y-m-d', 'date_format:Y-m-d', 'personal', type: 'date'),
                self::r('religion', 'id_agama', true, 'value_map', 'integer', 'sensitive', reference: 'religion', type: 'integer'),
                self::r('nik', 'nik', true, 'digits', 'digits:16', 'sensitive'),
                self::r('nisn', 'nisn', false, 'digits|null_if_empty', 'digits:10', 'personal'),
                self::r('nationality', 'kewarganegaraan', true, 'trim|upper', 'size:2', 'personal'),
                self::r('address_line', 'jalan', false, 'trim|null_if_empty', 'string|max:80', 'personal'),
                self::r('village', 'kelurahan', true, 'trim', 'string|max:60', 'personal'),
                self::r('postal_code', 'kode_pos', false, 'digits|null_if_empty', 'digits:5', 'personal'),
                self::r('region_code', 'id_wilayah', true, 'value_map', 'string|max:8', 'personal', reference: 'region'),
                self::r('residence_type', 'id_jenis_tinggal', false, 'value_map', 'integer', 'personal', reference: 'residence_type', type: 'integer'),
                self::r('transportation', 'id_alat_transportasi', false, 'value_map', 'integer', 'personal', reference: 'transportation', type: 'integer'),
                self::r('phone', 'handphone', false, 'trim|null_if_empty', 'string|max:20', 'personal'),
                self::r('email', 'email', false, 'trim|lower|null_if_empty', 'email|max:60', 'personal'),
                self::r('kps_recipient', 'penerima_kps', true, 'bool_int', 'in:0,1', 'sensitive', type: 'integer'),
                self::r('father_name', 'nama_ayah', false, 'trim|null_if_empty', 'string|max:100', 'personal'),
                self::r('mother_name', 'nama_ibu_kandung', true, 'trim', 'string|max:100', 'sensitive'),
                self::r(null, 'id_kebutuhan_khusus_mahasiswa', true, 'default:0', 'integer', 'sensitive', 'Default 0 sesuai panduan.', 'integer'),
                self::r(null, 'id_kebutuhan_khusus_ayah', true, 'default:0', 'integer', 'sensitive', 'Default 0 sesuai panduan.', 'integer'),
                self::r(null, 'id_kebutuhan_khusus_ibu', true, 'default:0', 'integer', 'sensitive', 'Default 0 sesuai panduan.', 'integer'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'student_registration', 'external_entity' => 'InsertRiwayatPendidikanMahasiswa', 'notes' => 'id_perguruan_tinggi diambil dari pengaturan provider (isi dari GetProfilPT). Biaya masuk dari KEU (komponen pddikti_category=entry_fee).', 'fields' => [
                self::r('student_id', 'id_mahasiswa', true, $refStudent, 'string', 'internal', 'ID biodata hasil InsertBiodataMahasiswa.', 'uuid'),
                self::r('nim', 'nim', true, 'trim', 'string|max:24', 'personal'),
                self::r('admission_path_code', 'id_jenis_daftar', true, 'value_map', 'string', 'internal', reference: 'registration_type'),
                self::r('entry_term_id', 'id_periode_masuk', true, 'value_map', 'string', 'internal', reference: 'academic_term'),
                self::r('enrolled_at', 'tanggal_daftar', true, 'date:Y-m-d', 'date_format:Y-m-d', 'internal', type: 'date'),
                self::r(null, 'id_perguruan_tinggi', true, 'provider_setting:id_perguruan_tinggi', 'string', 'public', 'Isi Pengaturan → id_perguruan_tinggi dari GetProfilPT.', 'uuid'),
                self::r('study_program_code', 'id_prodi', true, 'value_map', 'string', 'public', reference: 'study_program', type: 'uuid'),
                self::r('entry_fee', 'biaya_masuk', true, 'number:2', 'numeric|min:0', 'personal', type: 'decimal'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'curriculum', 'external_entity' => 'InsertKurikulum', 'notes' => 'Gap: SKS wajib/pilihan belum dikelola One Atma — wajib dilengkapi sebelum aktivasi.', 'fields' => [
                self::r('name', 'nama_kurikulum', true, 'trim', 'string|max:60', 'public'),
                self::r('study_program_code', 'id_prodi', true, 'value_map', 'string', 'public', reference: 'study_program', type: 'uuid'),
                self::r('total_credits', 'jumlah_sks_lulus', true, '', 'integer|min:1', 'public', type: 'integer'),
                self::r('required_credits', 'jumlah_sks_wajib', true, '', 'integer|min:0', 'public', type: 'integer'),
                self::r('elective_credits', 'jumlah_sks_pilihan', true, '', 'integer|min:0', 'public', type: 'integer'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'course', 'external_entity' => 'InsertMataKuliah', 'fields' => [
                self::r('code', 'kode_mata_kuliah', true, 'trim', 'string|max:20', 'public'),
                self::r('name', 'nama_mata_kuliah', true, 'trim', 'string|max:200', 'public'),
                self::r('study_program_code', 'id_prodi', true, 'value_map', 'string', 'public', reference: 'study_program', type: 'uuid'),
                self::r('credits', 'sks_mata_kuliah', true, '', 'integer|min:0', 'public', type: 'integer'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'class_section', 'external_entity' => 'InsertKelasKuliah', 'fields' => [
                self::r('study_program_code', 'id_prodi', true, 'value_map', 'string', 'public', reference: 'study_program', type: 'uuid'),
                self::r('academic_term_id', 'id_semester', true, 'value_map', 'string|size:5', 'public', reference: 'academic_term'),
                self::r('course_id', 'id_matkul', true, 'external_ref:course:InsertMataKuliah', 'string', 'public', type: 'uuid'),
                self::r('class_code', 'nama_kelas_kuliah', true, 'trim', 'string', 'public'),
                self::r('term_start_date', 'tanggal_mulai_efektif', false, 'date:Y-m-d', 'date_format:Y-m-d', 'public', type: 'date'),
                self::r('term_end_date', 'tanggal_akhir_efektif', false, 'date:Y-m-d', 'date_format:Y-m-d', 'public', type: 'date'),
                self::r('capacity', 'kapasitas', false, '', 'integer|min:0', 'public', type: 'integer'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'class_lecturer', 'external_entity' => 'InsertDosenPengajarKelasKuliah', 'notes' => 'Butuh penautan dosen (GetListPenugasanDosen) lebih dulu. Gap: rencana pertemuan belum dikelola One Atma.', 'fields' => [
                self::r('lecturer_id', 'id_registrasi_dosen', true, 'external_ref:lecturer:GetListPenugasanDosen', 'string', 'internal', type: 'uuid'),
                self::r('class_section_id', 'id_kelas_kuliah', true, $refClass, 'string', 'internal', type: 'uuid'),
                self::r('credits', 'sks_substansi_total', true, 'number:2', 'numeric|min:0', 'public', type: 'decimal'),
                self::r('planned_meetings', 'rencana_minggu_pertemuan', true, '', 'integer|min:1', 'public', type: 'integer'),
                self::r('realized_meetings', 'realisasi_minggu_pertemuan', false, '', 'integer|min:0', 'public', type: 'integer'),
                self::r(null, 'id_jenis_evaluasi', true, 'default:default|value_map', 'string', 'public', 'Petakan nilai "default" ke jenis evaluasi kampus.', reference: 'evaluation_type'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'krs_item', 'external_entity' => 'InsertPesertaKelasKuliah', 'fields' => [
                self::r('class_section_id', 'id_kelas_kuliah', true, $refClass, 'string', 'internal', type: 'uuid'),
                self::r('student_id', 'id_registrasi_mahasiswa', true, $refRegistration, 'string', 'internal', type: 'uuid'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'grade', 'external_entity' => 'UpdateNilaiPerkuliahanKelas', 'notes' => 'Keputusan pemilik: huruf nilai (AB, BC) harus sesuai skala nilai prodi di Neo Feeder.', 'fields' => [
                self::r('student_id', 'id_registrasi_mahasiswa', true, $refRegistration, 'string', 'internal', type: 'uuid'),
                self::r('class_section_id', 'id_kelas_kuliah', true, $refClass, 'string', 'internal', type: 'uuid'),
                self::r('score', 'nilai_angka', false, 'number:1', 'numeric|between:0,100', 'personal', type: 'decimal'),
                self::r('grade_index', 'nilai_indeks', true, 'number:2', 'numeric|between:0,4', 'personal', type: 'decimal'),
                self::r('letter_grade', 'nilai_huruf', true, 'trim|upper', 'string|max:3', 'personal'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'student_term_activity', 'external_entity' => 'InsertPerkuliahanMahasiswa', 'notes' => 'IPS/IPK dari StudentGradeService (sama dengan KHS). Biaya semester dari KEU (pddikti_category=term_fee).', 'fields' => [
                self::r('academic_term_id', 'id_semester', true, 'value_map', 'string|size:5', 'public', reference: 'academic_term'),
                self::r('student_id', 'id_registrasi_mahasiswa', true, $refRegistration, 'string', 'internal', type: 'uuid'),
                self::r('student_status', 'id_status_mahasiswa', true, 'value_map', 'string|max:1', 'personal', reference: 'student_status'),
                self::r('ips', 'ips', false, 'number:2', 'numeric|between:0,4', 'personal', type: 'decimal'),
                self::r('ipk', 'ipk', false, 'number:2', 'numeric|between:0,4', 'personal', type: 'decimal'),
                self::r('term_credits', 'sks_semester', false, '', 'integer|min:0', 'personal', type: 'integer'),
                self::r('cumulative_credits', 'total_sks', false, '', 'integer|min:0', 'personal', type: 'integer'),
                self::r('term_fee', 'biaya_kuliah_smt', true, 'number:2', 'numeric|min:0', 'personal', type: 'decimal'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'lecturer', 'external_entity' => 'GetListPenugasanDosen', 'notes' => 'Penautan: mencari id_registrasi_dosen berdasarkan NIDN. NEEDS_VERIFICATION — uji di sandbox.', 'fields' => [
                self::r('nidn', 'nidn', true, 'digits', 'string|max:20', 'personal'),
            ]],
            ['provider_code' => self::NF, 'internal_entity' => 'student', 'external_entity' => 'GetListMahasiswa', 'notes' => 'Baca untuk verifikasi keberadaan mahasiswa berdasarkan NIM.', 'fields' => [
                self::r('nim', 'nim', true, 'trim', 'string|max:24', 'personal'),
            ]],

            // ---------------- SISTER ----------------
            ['provider_code' => 'sister', 'internal_entity' => 'lecturer', 'external_entity' => 'referensi/sdm', 'notes' => 'Penautan id_sdm berdasarkan NIDN (parameter id_sp opsional dari pengaturan provider). NEEDS_VERIFICATION.', 'fields' => [
                self::r('nidn', 'nidn', true, 'digits', 'string|max:20', 'personal'),
            ]],
        ];
    }

    /** @return array<string, mixed> */
    private static function r(?string $internal, string $external, bool $required, string $transform = '', string $validation = '', string $privacy = 'internal', string $description = '', string $type = 'string', ?string $reference = null): array
    {
        return [
            'internal_field' => $internal,
            'external_field' => $external,
            'data_type' => $type,
            'required' => $required,
            'transform' => $transform,
            'reference_code' => $reference,
            'validation' => $validation,
            'privacy' => $privacy,
            'description' => $description,
        ];
    }
}
