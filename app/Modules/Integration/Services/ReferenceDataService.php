<?php

namespace Modules\Integration\Services;

use App\Models\User;
use App\Support\Http\Exceptions\ConflictException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Modules\Academic\Enums\StudentStatus;
use Modules\Academic\Models\AcademicTerm;
use Modules\Academic\Models\Student;
use Modules\Academic\Models\StudentProfile;
use Modules\Academic\Models\StudyProgram;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationReferenceValue;
use Modules\Integration\Support\LogSanitizer;

/**
 * Data referensi nasional (agama, status mahasiswa, id_prodi, id_semester,
 * wilayah, ...) DITARIK dari provider — tidak di-hard-code — lalu
 * dipasangkan dengan nilai internal pada Value Map.
 */
class ReferenceDataService
{
    /** Opsi daftar ulang PMB (ReRegistrationController) — nilai internal, bukan kode nasional. */
    private const PMB_OPTIONS = [
        'residence_type' => ['orang_tua', 'wali', 'kos', 'asrama', 'panti', 'lainnya'],
        'transportation' => ['jalan_kaki', 'sepeda', 'motor', 'mobil', 'angkutan_umum', 'ojek', 'lainnya'],
    ];

    public function __construct(
        private readonly ProviderRegistry $registry,
        private readonly IntegrationAuditor $auditor,
    ) {}

    /** @return array<string, array<string, mixed>> */
    public function codeSets(IntegrationProvider $provider): array
    {
        return (array) (ProviderCatalog::find($provider->code)['reference_sets'] ?? []);
    }

    public function pull(IntegrationProvider $provider, string $codeSet, ?User $actor = null): int
    {
        $definition = $this->codeSets($provider)[$codeSet] ?? throw new ConflictException("Code set '{$codeSet}' tidak tersedia untuk provider ini.", 'UNKNOWN_CODE_SET');

        if (! $this->registry->isConnectedFor($provider, $provider->environment)) {
            throw new ConflictException('Uji koneksi harus berhasil sebelum menarik data referensi.', 'CONNECTION_NOT_VERIFIED');
        }

        $context = $this->registry->context($provider);
        $rows = $this->registry->adapter($provider)->fetchReference($context, $definition['operation']);
        $valueField = $definition['value_field'];

        if ($rows !== [] && ! array_key_exists($valueField, $rows[0])) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "Respons {$definition['operation']} tidak memuat kolom {$valueField}. Kolom yang diterima: ".implode(', ', array_slice(array_keys($rows[0]), 0, 15)).'. Perbarui katalog setelah verifikasi.');
        }

        $environment = $provider->environment->value;
        $now = Carbon::now();

        DB::transaction(function () use ($provider, $codeSet, $rows, $valueField, $environment, $now): void {
            $kept = [];

            foreach ($rows as $row) {
                $value = trim((string) ($row[$valueField] ?? ''));

                if ($value === '') {
                    continue;
                }

                $kept[] = $value;
                IntegrationReferenceValue::query()->updateOrCreate(
                    ['provider_code' => $provider->code, 'environment' => $environment, 'code_set' => $codeSet, 'external_value' => mb_substr($value, 0, 100)],
                    ['external_label' => mb_substr($this->label($row, $valueField), 0, 255), 'raw' => LogSanitizer::sanitize(array_slice($row, 0, 15, true)), 'fetched_at' => $now],
                );
            }

            IntegrationReferenceValue::query()->where('provider_code', $provider->code)->where('environment', $environment)
                ->where('code_set', $codeSet)->whereNotIn('external_value', $kept === [] ? [''] : $kept)->delete();
        });

        $this->auditor->record('reference.pulled', $provider->code, $provider, ['code_set' => $codeSet, 'operation' => $definition['operation'], 'rows' => count($rows)], $context->correlationId, $actor);

        return count($rows);
    }

    /**
     * Nilai internal yang perlu dipasangkan untuk sebuah code set.
     *
     * @return array<int, array{value: string, label: string}>
     */
    public function internalValues(?string $internalSource): array
    {
        return match ($internalSource) {
            'study_program' => StudyProgram::query()->orderBy('code')->get()->map(fn ($p) => ['value' => (string) $p->code, 'label' => "{$p->code} — {$p->name}"])->all(),
            'academic_term' => AcademicTerm::query()->orderByDesc('start_date')->get()->map(fn ($t) => ['value' => (string) $t->id, 'label' => $t->academic_year.' '.($t->semester?->value ?? '')])->all(),
            'student_status' => array_map(fn (StudentStatus $s) => ['value' => $s->value, 'label' => $s->label()], StudentStatus::cases()),
            'religion' => $this->distinct(StudentProfile::query()->whereNotNull('religion')->distinct()->orderBy('religion')->pluck('religion')->all()),
            'region' => $this->distinct(StudentProfile::query()->whereNotNull('region_code')->distinct()->orderBy('region_code')->pluck('region_code')->all()),
            'admission_path' => $this->distinct(Student::query()->whereNotNull('admission_path_code')->distinct()->orderBy('admission_path_code')->pluck('admission_path_code')->all()),
            'residence_type', 'transportation' => $this->distinct(self::PMB_OPTIONS[$internalSource]),
            'gender' => [['value' => 'male', 'label' => 'Laki-laki'], ['value' => 'female', 'label' => 'Perempuan']],
            default => [['value' => 'default', 'label' => 'Nilai bawaan (default)']],
        };
    }

    /**
     * @param  array<int, mixed>  $values
     * @return array<int, array{value: string, label: string}>
     */
    private function distinct(array $values): array
    {
        return array_values(array_map(fn ($v) => ['value' => (string) $v, 'label' => (string) $v], array_unique(array_filter($values, fn ($v) => $v !== null && $v !== ''))));
    }

    /** @param  array<string, mixed>  $row */
    private function label(array $row, string $valueField): string
    {
        foreach ($row as $key => $value) {
            if ($key !== $valueField && is_string($value) && str_starts_with(strtolower((string) $key), 'nama')) {
                return $value;
            }
        }

        foreach ($row as $key => $value) {
            if ($key !== $valueField && is_string($value) && $value !== '') {
                return $value;
            }
        }

        return (string) ($row[$valueField] ?? '');
    }
}
