<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\ClassSection;

class ClassSectionSource extends EntitySource
{
    public function entity(): string
    {
        return 'class_section';
    }

    public function label(): string
    {
        return 'Kelas kuliah';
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
            'class_code' => self::f('Kode/nama kelas', 'string', 'public'),
            'course_id' => self::f('ID mata kuliah (internal)'),
            'academic_term_id' => self::f('ID semester (internal)'),
            'study_program_code' => self::f('Kode prodi internal'),
            'capacity' => self::f('Kapasitas', 'integer', 'public'),
            'term_start_date' => self::f('Tanggal mulai semester', 'date', 'public'),
            'term_end_date' => self::f('Tanggal akhir semester', 'date', 'public'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(ClassSection::query()->with(['studyProgram', 'academicTerm', 'course']), $filters, [
            'study_program_id' => 'study_program_id',
            'academic_term_id' => 'academic_term_id',
        ])->orderBy('class_code');
    }

    public function display(Model $model): string
    {
        /** @var ClassSection $model */
        return trim(($model->course?->code ?? '').' '.$model->class_code);
    }

    public function attributes(Model $model): array
    {
        /** @var ClassSection $model */
        return [
            'class_code' => $model->class_code,
            'course_id' => $model->course_id,
            'academic_term_id' => $model->academic_term_id,
            'study_program_code' => $model->studyProgram?->code,
            'capacity' => $model->capacity,
            'term_start_date' => $model->academicTerm?->start_date?->format('Y-m-d'),
            'term_end_date' => $model->academicTerm?->end_date?->format('Y-m-d'),
        ];
    }
}
