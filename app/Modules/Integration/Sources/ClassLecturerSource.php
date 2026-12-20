<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Modules\Academic\Models\ClassSection;

/**
 * Dosen pengajar kelas (class_sections.lecturer_id). Gap: rencana jumlah
 * pertemuan tidak disimpan One Atma (planned_meetings null); realisasi
 * diambil dari nomor pertemuan presensi tertinggi.
 */
class ClassLecturerSource extends EntitySource
{
    public function entity(): string
    {
        return 'class_lecturer';
    }

    public function label(): string
    {
        return 'Dosen pengajar kelas';
    }

    public function module(): string
    {
        return 'Academic';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id', 'academic_term_id'];
    }

    public function fields(): array
    {
        return [
            'class_section_id' => self::f('ID kelas (internal)'),
            'lecturer_id' => self::f('ID dosen (internal)'),
            'lecturer_nidn' => self::f('NIDN dosen', 'string', 'personal'),
            'credits' => self::f('SKS mata kuliah', 'decimal', 'public'),
            'planned_meetings' => self::f('Rencana pertemuan (belum tersedia di One Atma)', 'integer'),
            'realized_meetings' => self::f('Realisasi pertemuan (presensi)', 'integer'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(ClassSection::query()->whereNotNull('lecturer_id')->with(['course', 'lecturer']), $filters, [
            'study_program_id' => 'study_program_id',
            'academic_term_id' => 'academic_term_id',
        ])->orderBy('class_code');
    }

    public function display(Model $model): string
    {
        /** @var ClassSection $model */
        return trim(($model->course?->code ?? '').' '.$model->class_code.' — '.($model->lecturer?->name ?? ''));
    }

    public function attributes(Model $model): array
    {
        /** @var ClassSection $model */
        $realized = DB::table('attendances')
            ->join('krs_items', 'krs_items.id', '=', 'attendances.krs_item_id')
            ->where('krs_items.class_section_id', $model->id)
            ->max('attendances.meeting_number');

        return [
            'class_section_id' => $model->id,
            'lecturer_id' => $model->lecturer_id,
            'lecturer_nidn' => $model->lecturer?->nidn,
            'credits' => $model->course?->credits,
            'planned_meetings' => null,
            'realized_meetings' => $realized === null ? null : (int) $realized,
        ];
    }
}
