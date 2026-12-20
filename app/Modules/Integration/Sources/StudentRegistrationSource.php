<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\AcademicTerm;
use Modules\Academic\Models\Student;

/**
 * Riwayat pendidikan (registrasi) mahasiswa di prodi. `entry_fee` diambil
 * dari tagihan KEU yang komponennya ber-`pddikti_category = entry_fee`.
 */
class StudentRegistrationSource extends EntitySource
{
    public function entity(): string
    {
        return 'student_registration';
    }

    public function label(): string
    {
        return 'Mahasiswa (riwayat pendidikan/registrasi)';
    }

    public function module(): string
    {
        return 'Academic + Finance (biaya masuk)';
    }

    public function filters(): array
    {
        return ['ids', 'study_program_id', 'admission_year', 'status'];
    }

    public function fields(): array
    {
        return [
            'student_id' => self::f('ID mahasiswa (internal)'),
            'nim' => self::f('NIM', 'string', 'personal'),
            'enrolled_at' => self::f('Tanggal daftar/masuk', 'date'),
            'entry_term_id' => self::f('Semester masuk (ID internal)'),
            'admission_path_code' => self::f('Jalur/jenis pendaftaran (kode PMB)'),
            'study_program_code' => self::f('Kode prodi internal'),
            'entry_fee' => self::f('Biaya masuk (KEU, pddikti_category=entry_fee)', 'decimal'),
        ];
    }

    public function query(array $filters): Builder
    {
        return $this->applyFilters(Student::query()->with('studyProgram'), $filters, [
            'study_program_id' => 'study_program_id',
            'admission_year' => 'admission_year',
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
        $enrolled = $model->enrolled_at;
        $term = $enrolled === null ? null : AcademicTerm::query()
            ->whereDate('start_date', '<=', $enrolled)->whereDate('end_date', '>=', $enrolled)->first();

        return [
            'student_id' => $model->id,
            'nim' => $model->nim,
            'enrolled_at' => $enrolled?->format('Y-m-d'),
            'entry_term_id' => $term?->id,
            'admission_path_code' => $model->admission_path_code,
            'study_program_code' => $model->studyProgram?->code,
            'entry_fee' => FeeAggregator::forStudent($model->id, null, 'entry_fee'),
        ];
    }
}
