<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Modules\Academic\Models\Lecturer;
use Modules\HumanResource\Models\EmployeeCertification;

/** Sertifikasi (profesi/kompetensi) pegawai yang berstatus dosen — untuk SISTER (tulis: RESEARCH_REQUIRED). */
class LecturerCertificationSource extends EntitySource
{
    public function entity(): string
    {
        return 'lecturer_certification';
    }

    public function label(): string
    {
        return 'Sertifikasi dosen/profesi';
    }

    public function module(): string
    {
        return 'HumanResource';
    }

    public function fields(): array
    {
        return [
            'lecturer_nidn' => self::f('NIDN dosen', 'string', 'personal'),
            'name' => self::f('Nama sertifikasi', 'string', 'public'),
            'issuer' => self::f('Penerbit', 'string', 'public'),
            'certificate_number' => self::f('Nomor sertifikat', 'string', 'personal'),
            'issued_at' => self::f('Tanggal terbit', 'date', 'public'),
            'expires_at' => self::f('Berlaku sampai', 'date', 'public'),
        ];
    }

    public function query(array $filters): Builder
    {
        $lecturerEmployees = Lecturer::query()->whereNotNull('employee_id')->select('employee_id');

        return $this->applyFilters(EmployeeCertification::query()->whereIn('employee_id', $lecturerEmployees), $filters, [])->orderByDesc('issued_at');
    }

    public function display(Model $model): string
    {
        /** @var EmployeeCertification $model */
        return "{$model->name} ({$model->issuer})";
    }

    public function attributes(Model $model): array
    {
        /** @var EmployeeCertification $model */
        return [
            'lecturer_nidn' => Lecturer::query()->where('employee_id', $model->employee_id)->value('nidn'),
            'name' => $model->name,
            'issuer' => $model->issuer,
            'certificate_number' => $model->certificate_number,
            'issued_at' => $model->issued_at?->format('Y-m-d'),
            'expires_at' => $model->expires_at?->format('Y-m-d'),
        ];
    }
}
