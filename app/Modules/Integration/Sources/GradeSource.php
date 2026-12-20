<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Grade;

/** Nilai akhir per peserta kelas (grades → krs_items). Hanya nilai yang sudah berhuruf. */
class GradeSource extends EntitySource
{
    public function entity(): string
    {
        return 'grade';
    }

    public function label(): string
    {
        return 'Nilai perkuliahan';
    }

    public function module(): string
    {
        return 'Academic';
    }

    public function filters(): array
    {
        return ['ids', 'academic_term_id', 'class_section_id'];
    }

    public function fields(): array
    {
        return [
            'student_id' => self::f('ID mahasiswa (internal)'),
            'nim' => self::f('NIM', 'string', 'personal'),
            'class_section_id' => self::f('ID kelas (internal)'),
            'score' => self::f('Nilai angka', 'decimal', 'personal'),
            'letter_grade' => self::f('Nilai huruf', 'string', 'personal'),
            'grade_index' => self::f('Nilai indeks (bobot)', 'decimal', 'personal'),
        ];
    }

    public function query(array $filters): Builder
    {
        $query = Grade::query()->whereNotNull('letter_grade')->with(['krsItem.student', 'krsItem.classSection.course']);

        if (! empty($filters['academic_term_id'])) {
            $query->whereHas('krsItem', fn (Builder $q) => $q->where('academic_term_id', $filters['academic_term_id']));
        }

        if (! empty($filters['class_section_id'])) {
            $query->whereHas('krsItem', fn (Builder $q) => $q->where('class_section_id', $filters['class_section_id']));
        }

        return $this->applyFilters($query, ['ids' => $filters['ids'] ?? null], [])->orderBy('id');
    }

    public function display(Model $model): string
    {
        /** @var Grade $model */
        return ($model->krsItem?->student?->nim ?? '?').' @ '.($model->krsItem?->classSection?->course?->code ?? '?');
    }

    public function attributes(Model $model): array
    {
        /** @var Grade $model */
        return [
            'student_id' => $model->krsItem?->student_id,
            'nim' => $model->krsItem?->student?->nim,
            'class_section_id' => $model->krsItem?->class_section_id,
            'score' => $model->score,
            'letter_grade' => $model->letter_grade?->value,
            'grade_index' => $model->letter_grade?->weight(),
        ];
    }
}
