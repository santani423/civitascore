<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Enums\KrsItemStatus;
use Modules\Academic\Models\KrsItem;

/** Peserta kelas = item KRS berstatus enrolled. */
class KrsParticipantSource extends EntitySource
{
    public function entity(): string
    {
        return 'krs_item';
    }

    public function label(): string
    {
        return 'Peserta kelas (KRS)';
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
            'academic_term_id' => self::f('ID semester (internal)'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(KrsItem::query()->where('status', KrsItemStatus::Enrolled->value)->with(['student', 'classSection.course']), $filters, [
            'academic_term_id' => 'academic_term_id',
            'class_section_id' => 'class_section_id',
        ])->orderBy('id');
    }

    public function display(Model $model): string
    {
        /** @var KrsItem $model */
        return ($model->student?->nim ?? '?').' @ '.trim(($model->classSection?->course?->code ?? '').' '.($model->classSection?->class_code ?? ''));
    }

    public function attributes(Model $model): array
    {
        /** @var KrsItem $model */
        return [
            'student_id' => $model->student_id,
            'nim' => $model->student?->nim,
            'class_section_id' => $model->class_section_id,
            'academic_term_id' => $model->academic_term_id,
        ];
    }
}
