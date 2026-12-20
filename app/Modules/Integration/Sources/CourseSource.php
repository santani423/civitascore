<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Course;

class CourseSource extends EntitySource
{
    public function entity(): string
    {
        return 'course';
    }

    public function label(): string
    {
        return 'Mata kuliah';
    }

    public function module(): string
    {
        return 'Academic';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id', 'curriculum_id'];
    }

    public function fields(): array
    {
        return [
            'code' => self::f('Kode mata kuliah', 'string', 'public'),
            'name' => self::f('Nama mata kuliah', 'string', 'public'),
            'credits' => self::f('SKS', 'integer', 'public'),
            'semester_level' => self::f('Semester', 'integer', 'public'),
            'study_program_code' => self::f('Kode prodi internal'),
            'curriculum_id' => self::f('ID kurikulum (internal)'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(Course::query()->with('studyProgram'), $filters, [
            'study_program_id' => 'study_program_id',
            'curriculum_id' => 'curriculum_id',
        ])->orderBy('code');
    }

    public function display(Model $model): string
    {
        /** @var Course $model */
        return "{$model->code} — {$model->name}";
    }

    public function attributes(Model $model): array
    {
        /** @var Course $model */
        return [
            'code' => $model->code,
            'name' => $model->name,
            'credits' => $model->credits,
            'semester_level' => $model->semester_level,
            'study_program_code' => $model->studyProgram?->code,
            'curriculum_id' => $model->curriculum_id,
        ];
    }
}
