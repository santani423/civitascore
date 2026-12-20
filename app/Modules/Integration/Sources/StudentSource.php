<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Student;
use Modules\Academic\Models\StudentProfile;

/**
 * Biodata mahasiswa: `students` + `student_profiles` (data identitas yang
 * dikumpulkan PMB saat daftar ulang dan dibawa saat konversi NIM).
 */
class StudentSource extends EntitySource
{
    public function entity(): string
    {
        return 'student';
    }

    public function label(): string
    {
        return 'Mahasiswa (biodata)';
    }

    public function module(): string
    {
        return 'Academic + Admission (student_profiles)';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id', 'admission_year', 'status'];
    }

    public function fields(): array
    {
        return [
            'student_id' => self::f('ID mahasiswa (internal)'),
            'nim' => self::f('NIM', 'string', 'personal'),
            'name' => self::f('Nama lengkap', 'string', 'personal'),
            'email' => self::f('Email', 'string', 'personal'),
            'phone' => self::f('Nomor HP', 'string', 'personal'),
            'gender' => self::f('Jenis kelamin', 'string', 'personal'),
            'birth_place' => self::f('Tempat lahir', 'string', 'personal'),
            'birth_date' => self::f('Tanggal lahir', 'date', 'personal'),
            'religion' => self::f('Agama', 'string', 'sensitive'),
            'nik' => self::f('NIK', 'string', 'sensitive'),
            'nisn' => self::f('NISN', 'string', 'personal'),
            'nationality' => self::f('Kewarganegaraan (ISO-2)', 'string', 'personal'),
            'mother_name' => self::f('Nama ibu kandung', 'string', 'sensitive'),
            'father_name' => self::f('Nama ayah', 'string', 'personal'),
            'address_line' => self::f('Alamat (jalan)', 'string', 'personal'),
            'village' => self::f('Kelurahan/desa', 'string', 'personal'),
            'district' => self::f('Kecamatan', 'string', 'personal'),
            'city' => self::f('Kota/kabupaten', 'string', 'personal'),
            'province' => self::f('Provinsi', 'string', 'personal'),
            'postal_code' => self::f('Kode pos', 'string', 'personal'),
            'region_code' => self::f('Kode wilayah', 'string', 'personal'),
            'residence_type' => self::f('Jenis tinggal (data daftar ulang)', 'string', 'personal'),
            'transportation' => self::f('Alat transportasi (data daftar ulang)', 'string', 'personal'),
            'kps_recipient' => self::f('Penerima KPS', 'boolean', 'sensitive'),
            'admission_year' => self::f('Angkatan', 'integer'),
            'status' => self::f('Status mahasiswa'),
            'study_program_code' => self::f('Kode prodi internal'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(Student::query()->with('studyProgram'), $filters, [
            'study_program_id' => 'study_program_id',
            'admission_year' => 'admission_year',
            'status' => 'status',
        ])->orderBy('nim');
    }

    public function display(Model $model): string
    {
        /** @var Student $model */
        return "{$model->nim} — {$model->name}";
    }

    public function attributes(Model $model): array
    {
        /** @var Student $model */
        $profile = StudentProfile::query()->where('student_id', $model->id)->first();
        $extra = (array) ($profile?->pddikti_extra ?? []);

        return [
            'student_id' => $model->id,
            'nim' => $model->nim,
            'name' => $model->name,
            'email' => $model->email,
            'phone' => $model->phone,
            'gender' => $model->gender,
            'birth_place' => $model->birth_place,
            'birth_date' => $model->tanggal_lahir?->format('Y-m-d'),
            'religion' => $profile?->religion,
            'nik' => $profile?->nik,
            'nisn' => $profile?->nisn,
            'nationality' => $profile?->nationality,
            'mother_name' => $profile?->mother_name,
            'father_name' => $profile?->father_name,
            'address_line' => $profile?->address_line,
            'village' => $profile?->village,
            'district' => $profile?->district,
            'city' => $profile?->city,
            'province' => $profile?->province,
            'postal_code' => $profile?->postal_code,
            'region_code' => $profile?->region_code,
            'residence_type' => $extra['residence_type'] ?? null,
            'transportation' => $extra['transportation'] ?? null,
            'kps_recipient' => $extra['kps_recipient'] ?? null,
            'admission_year' => $model->admission_year,
            'status' => $model->status?->value,
            'study_program_code' => $model->studyProgram?->code,
        ];
    }
}
