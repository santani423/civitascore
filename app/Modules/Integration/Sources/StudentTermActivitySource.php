<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Enums\KrsSubmissionStatus;
use Modules\Academic\Models\KrsSubmission;
use Modules\Academic\Services\StudentGradeService;
use Throwable;

/**
 * Aktivitas Kuliah Mahasiswa (AKM) per semester, dari KRS yang disetujui.
 * IPS/IPK/SKS dihitung StudentGradeService::khs() — sumber yang sama dengan
 * KHS di Portal Mahasiswa. Biaya semester dari tagihan KEU (term_fee).
 * Gap: status per semester memakai status mahasiswa saat ini.
 */
class StudentTermActivitySource extends EntitySource
{
    public function __construct(private readonly StudentGradeService $grades) {}

    public function entity(): string
    {
        return 'student_term_activity';
    }

    public function label(): string
    {
        return 'Aktivitas Kuliah Mahasiswa (AKM)';
    }

    public function module(): string
    {
        return 'Academic + Finance (biaya semester)';
    }

    public function filters(): array
    {
        return ['ids', 'academic_term_id'];
    }

    public function fields(): array
    {
        return [
            'student_id' => self::f('ID mahasiswa (internal)'),
            'nim' => self::f('NIM', 'string', 'personal'),
            'academic_term_id' => self::f('ID semester (internal)'),
            'student_status' => self::f('Status mahasiswa (saat ini)'),
            'ips' => self::f('IPS', 'decimal', 'personal'),
            'ipk' => self::f('IPK', 'decimal', 'personal'),
            'term_credits' => self::f('SKS semester (lulus/berhuruf)', 'integer', 'personal'),
            'cumulative_credits' => self::f('SKS total', 'integer', 'personal'),
            'term_fee' => self::f('Biaya kuliah semester (KEU, term_fee)', 'decimal', 'personal'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(KrsSubmission::query()->where('status', KrsSubmissionStatus::Approved->value)->with('student'), $filters, [
            'academic_term_id' => 'academic_term_id',
        ])->orderBy('id');
    }

    public function display(Model $model): string
    {
        /** @var KrsSubmission $model */
        return ($model->student?->nim ?? '?').' — AKM';
    }

    public function attributes(Model $model): array
    {
        /** @var KrsSubmission $model */
        $summary = null;

        try {
            $summary = $model->student ? ($this->grades->khs($model->student, $model->academic_term_id)['summary'] ?? null) : null;
        } catch (Throwable) {
            $summary = null;
        }

        return [
            'student_id' => $model->student_id,
            'nim' => $model->student?->nim,
            'academic_term_id' => $model->academic_term_id,
            'student_status' => $model->student?->status?->value,
            'ips' => $summary['ips'] ?? null,
            'ipk' => $summary['ipk'] ?? null,
            'term_credits' => $summary['term_credits'] ?? null,
            'cumulative_credits' => $summary['cumulative_credits'] ?? null,
            'term_fee' => FeeAggregator::forStudent($model->student_id, $model->academic_term_id, 'term_fee'),
        ];
    }
}
