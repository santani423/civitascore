<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Curriculum;

/**
 * Kurikulum. Catatan gap: One Atma belum menyimpan pembagian SKS wajib vs
 * pilihan (courses tidak punya jenis wajib/pilihan) — field tersebut bernilai
 * null dan mapping yang mewajibkannya akan gagal validasi dengan jelas.
 */
class CurriculumSource extends EntitySource
{
    public function entity(): string
    {
        return 'curriculum';
    }

    public function label(): string
    {
        return 'Kurikulum';
    }

    public function module(): string
    {
        return 'Academic';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id'];
    }

    public function fields(): array
    {
        return [
            'name' => self::f('Nama kurikulum', 'string', 'public'),
            'academic_year' => self::f('Tahun akademik mulai berlaku', 'string', 'public'),
            'study_program_code' => self::f('Kode prodi internal'),
            'total_credits' => self::f('Total SKS mata kuliah aktif', 'integer', 'public'),
            'required_credits' => self::f('SKS wajib (belum tersedia di One Atma)', 'integer', 'public'),
            'elective_credits' => self::f('SKS pilihan (belum tersedia di One Atma)', 'integer', 'public'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(Curriculum::query()->with('studyProgram'), $filters, ['study_program_id' => 'study_program_id'])->orderBy('name');
    }

    public function display(Model $model): string
    {
        /** @var Curriculum $model */
        return "{$model->name} ({$model->academic_year})";
    }

    public function attributes(Model $model): array
    {
        /** @var Curriculum $model */
        $total = (int) $model->courses()->where('is_active', true)->sum('credits');

        return [
            'name' => $model->name,
            'academic_year' => $model->academic_year,
            'study_program_code' => $model->studyProgram?->code,
            'total_credits' => $total > 0 ? $total : null,
            'required_credits' => null,
            'elective_credits' => null,
        ];
    }
}
