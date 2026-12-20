<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Enums\StudentStatus;
use Modules\Academic\Models\Student;

/**
 * Mahasiswa lulus / keluar. Gap: One Atma belum menyimpan nomor & tanggal
 * SK yudisium (wajib di Neo Feeder menurut materi LLDIKTI VI 2026) — field
 * bernilai null sampai modul kelulusan menyimpannya.
 */
class GraduationSource extends EntitySource
{
    public function entity(): string
    {
        return 'graduation';
    }

    public function label(): string
    {
        return 'Kelulusan / keluar';
    }

    public function module(): string
    {
        return 'Academic';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id', 'status'];
    }

    public function fields(): array
    {
        return [
            'student_id' => self::f('ID mahasiswa (internal)'),
            'nim' => self::f('NIM', 'string', 'personal'),
            'exit_status' => self::f('Status keluar'),
            'graduated_at' => self::f('Tanggal lulus', 'date', 'personal'),
            'decree_number' => self::f('Nomor SK yudisium (belum tersedia)', 'string'),
            'decree_date' => self::f('Tanggal SK yudisium (belum tersedia)', 'date'),
        ];
    }

    public function query(array $filters): Builder
    {
        $statuses = [StudentStatus::Graduated->value, StudentStatus::DroppedOut->value, StudentStatus::Resigned->value];

        return $this->applyFilters(Student::query()->whereIn('status', $statuses), $filters, [
            'study_program_id' => 'study_program_id',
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
        return [
            'student_id' => $model->id,
            'nim' => $model->nim,
            'exit_status' => $model->status?->value,
            'graduated_at' => $model->graduated_at?->format('Y-m-d'),
            'decree_number' => null,
            'decree_date' => null,
        ];
    }
}
