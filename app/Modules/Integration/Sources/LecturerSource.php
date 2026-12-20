<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Lecturer;

class LecturerSource extends EntitySource
{
    public function entity(): string
    {
        return 'lecturer';
    }

    public function label(): string
    {
        return 'Dosen';
    }

    public function module(): string
    {
        return 'Academic (lecturers) + HumanResource';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id', 'faculty_id'];
    }

    public function fields(): array
    {
        return [
            'nidn' => self::f('NIDN', 'string', 'personal'),
            'nidk' => self::f('NIDK', 'string', 'personal'),
            'nip' => self::f('NIP', 'string', 'personal'),
            'name' => self::f('Nama dosen', 'string', 'personal'),
            'email' => self::f('Email', 'string', 'personal'),
            'academic_rank' => self::f('Jabatan akademik'),
            'lecturer_status' => self::f('Status dosen'),
            'serdos_number' => self::f('Nomor sertifikat pendidik', 'string', 'personal'),
            'study_program_code' => self::f('Kode prodi homebase'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(Lecturer::query()->where('is_active', true)->with('studyProgram'), $filters, [
            'study_program_id' => 'study_program_id',
            'faculty_id' => 'faculty_id',
        ])->orderBy('name');
    }

    public function display(Model $model): string
    {
        /** @var Lecturer $model */
        return "{$model->nidn} — {$model->name}";
    }

    public function attributes(Model $model): array
    {
        /** @var Lecturer $model */
        return [
            'nidn' => $model->nidn,
            'nidk' => $model->nidk,
            'nip' => $model->nip,
            'name' => $model->name,
            'email' => $model->email,
            'academic_rank' => $model->academic_rank?->value,
            'lecturer_status' => $model->lecturer_status?->value,
            'serdos_number' => $model->serdos_number,
            'study_program_code' => $model->studyProgram?->code,
        ];
    }
}
