<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Lecturer;
use Modules\HumanResource\Models\LecturerActivity;

/** Tridharma (penelitian & pengabdian) dari Modul SDM — untuk SISTER (tulis: RESEARCH_REQUIRED). */
class LecturerActivitySource extends EntitySource
{
    public function entity(): string
    {
        return 'lecturer_activity';
    }

    public function label(): string
    {
        return 'Tridharma dosen (penelitian/pengabdian)';
    }

    public function module(): string
    {
        return 'HumanResource';
    }

    public function filters(): array
    {
        return ['ids', 'type'];
    }

    public function fields(): array
    {
        return [
            'lecturer_nidn' => self::f('NIDN dosen', 'string', 'personal'),
            'type' => self::f('Jenis (research/community_service)'),
            'title' => self::f('Judul', 'string', 'public'),
            'role' => self::f('Peran', 'string', 'public'),
            'year' => self::f('Tahun', 'integer', 'public'),
            'funding_source' => self::f('Sumber dana', 'string', 'public'),
            'amount' => self::f('Nilai dana', 'decimal', 'internal'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(LecturerActivity::query(), $filters, ['type' => 'type'])->orderByDesc('year');
    }

    public function display(Model $model): string
    {
        /** @var LecturerActivity $model */
        return "{$model->year} — {$model->title}";
    }

    public function attributes(Model $model): array
    {
        /** @var LecturerActivity $model */
        return [
            'lecturer_nidn' => Lecturer::query()->where('employee_id', $model->employee_id)->value('nidn'),
            'type' => $model->type?->value ?? $model->type,
            'title' => $model->title,
            'role' => $model->role,
            'year' => $model->year,
            'funding_source' => $model->funding_source,
            'amount' => $model->amount,
        ];
    }
}
