<?php

namespace Modules\Integration\Services;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Enums\PrivacyClass;
use Modules\Integration\Exceptions\MappingError;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationValueMap;
use Modules\Integration\Sources\EntitySource;
use Modules\Integration\Sources\EntitySourceRegistry;
use Modules\Integration\Support\MappedRecord;
use Throwable;

/**
 * Data Mapping Center: aturan pemetaan field internal → field provider
 * yang dapat dikonfigurasi dan berversi.
 *
 * Aturan (satu per field eksternal):
 *   internal_field  field EntitySource (null bila nilai dari transform)
 *   external_field  nama kolom provider (hanya dari dokumentasi resmi)
 *   data_type       string|integer|decimal|date|boolean|uuid
 *   required        bool
 *   transform       pipeline dipisah "|", lihat TRANSFORMS
 *   reference_code  code set value map (dipakai transform value_map)
 *   validation      aturan Laravel (subset aman, lihat ALLOWED_RULES)
 *   source_of_truth modul pemilik data
 *   privacy         public|internal|personal|sensitive
 *   description     catatan
 */
class MappingService
{
    public const TRANSFORMS = [
        'trim' => 'Hapus spasi di awal/akhir',
        'upper' => 'Huruf besar',
        'lower' => 'Huruf kecil',
        'digits' => 'Hanya angka',
        'null_if_empty' => 'String kosong → null',
        'bool_int' => 'Boolean → 1/0',
        'number:N' => 'Angka dengan N desimal',
        'date:FORMAT' => 'Format tanggal (mis. date:Y-m-d)',
        'default:NILAI' => 'Nilai bawaan bila kosong',
        'constant:NILAI' => 'Nilai tetap',
        'value_map' => 'Petakan nilai internal → kode provider (code set = reference_code)',
        'value_map:CODESET' => 'Sama, dengan code set eksplisit',
        'external_ref:ENTITAS:OPERASI' => 'ID eksternal dari entitas induk yang sudah tersinkron',
        'provider_setting:KUNCI' => 'Nilai dari pengaturan provider (mis. id_perguruan_tinggi)',
    ];

    public const ALLOWED_RULES = [
        'string', 'numeric', 'integer', 'digits', 'digits_between', 'size', 'max', 'min', 'between', 'in',
        'date', 'date_format', 'regex', 'email', 'alpha_num', 'alpha_dash', 'boolean', 'uuid', 'ulid',
    ];

    public const DATA_TYPES = ['string', 'integer', 'decimal', 'date', 'boolean', 'uuid'];

    public function __construct(private readonly EntitySourceRegistry $sources) {}

    /** @return array<int, array<string, mixed>> */
    public function rules(IntegrationMapping $mapping): array
    {
        return array_values(array_filter((array) $mapping->fields, 'is_array'));
    }

    public function map(IntegrationMapping $mapping, IntegrationProvider $provider, IntegrationEnvironment $environment, EntitySource $source, Model $model): MappedRecord
    {
        $attributes = $source->attributes($model);
        $values = [];
        $errors = [];

        foreach ($this->rules($mapping) as $rule) {
            $field = (string) $rule['external_field'];
            $internal = $rule['internal_field'] ?? null;
            $value = $internal ? ($attributes[$internal] ?? null) : null;

            try {
                $value = $this->transform($value, (string) ($rule['transform'] ?? ''), $rule, $mapping, $provider, $environment);
            } catch (MappingError $e) {
                $errors[$field][] = $e->getMessage();

                continue;
            }

            $values[$field] = $value;
        }

        foreach ($this->validate($mapping, $values) as $field => $messages) {
            $errors[$field] = array_values(array_unique([...($errors[$field] ?? []), ...$messages]));
        }

        $keyFields = (array) ($mapping->key_fields ?? []);
        $values = array_filter($values, fn ($v) => $v !== null && $v !== '');
        $key = array_intersect_key($values, array_flip($keyFields));
        $payload = $mapping->operation_type === OperationType::Update ? array_diff_key($values, $key) : $values;

        return new MappedRecord(
            internalId: $source->key($model),
            label: mb_substr($source->display($model), 0, 255),
            payload: $payload,
            key: $key,
            errors: $errors,
            hash: self::hash(['payload' => $payload, 'key' => $key]),
        );
    }

    /** @param  array<string, mixed>  $value */
    public static function hash(array $value): string
    {
        return hash('sha256', json_encode(self::sortRecursive($value), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION));
    }

    public static function idempotencyKey(string $provider, IntegrationEnvironment $environment, string $externalEntity, string $internalEntity, string $internalId, string $payloadHash): string
    {
        return hash('sha256', implode('|', [$provider, $environment->value, $externalEntity, $internalEntity, $internalId, $payloadHash]));
    }

    /**
     * Payload untuk ditampilkan: kolom sensitif disembunyikan, kolom personal
     * disamarkan sebagian. Payload utuh hanya ada terenkripsi di database.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function maskPayload(IntegrationMapping $mapping, array $payload): array
    {
        $privacy = [];

        foreach ($this->rules($mapping) as $rule) {
            $privacy[$rule['external_field']] = PrivacyClass::tryFrom((string) ($rule['privacy'] ?? '')) ?? PrivacyClass::Internal;
        }

        $masked = [];

        foreach ($payload as $field => $value) {
            $class = $privacy[$field] ?? PrivacyClass::Personal;
            $masked[$field] = match ($class) {
                PrivacyClass::Sensitive => $value === null ? null : '[DISAMARKAN]',
                PrivacyClass::Personal => self::partialMask($value),
                default => $value,
            };
        }

        return $masked;
    }

    public static function partialMask(mixed $value): mixed
    {
        if (! is_string($value) && ! is_numeric($value)) {
            return $value;
        }

        $string = (string) $value;
        $length = mb_strlen($string);

        return $length <= 4 ? str_repeat('*', $length) : mb_substr($string, 0, 1).str_repeat('*', min(8, $length - 3)).mb_substr($string, -2);
    }

    /**
     * Validasi definisi mapping sebelum disimpan.
     *
     * @param  array<int, array<string, mixed>>  $fields
     * @param  array<int, string>  $keyFields
     *
     * @throws ValidationException
     */
    public function assertDefinition(string $providerCode, string $internalEntity, string $externalEntity, array $fields, array $keyFields): void
    {
        $errors = [];
        $capability = ProviderCatalog::capability($providerCode, $internalEntity, $externalEntity);

        if ($capability === null) {
            $errors['external_entity'][] = 'Operasi provider ini tidak terdaftar di katalog untuk entitas tersebut.';
        }

        if (! $this->sources->has($internalEntity)) {
            $errors['internal_entity'][] = 'Entitas internal tidak dikenal.';
        }

        $sourceFields = $this->sources->has($internalEntity) ? $this->sources->get($internalEntity)->fields() : [];
        $seen = [];

        foreach ($fields as $i => $rule) {
            $prefix = "fields.{$i}";
            $external = trim((string) ($rule['external_field'] ?? ''));

            if ($external === '' || preg_match('/^[A-Za-z_][A-Za-z0-9_\.]*$/', $external) !== 1) {
                $errors["{$prefix}.external_field"][] = 'Nama kolom eksternal tidak valid.';
            } elseif (isset($seen[$external])) {
                $errors["{$prefix}.external_field"][] = "Kolom {$external} dipetakan lebih dari sekali.";
            }

            $seen[$external] = true;
            $internal = $rule['internal_field'] ?? null;

            if ($internal !== null && $internal !== '' && ! array_key_exists($internal, $sourceFields)) {
                $errors["{$prefix}.internal_field"][] = "Field internal '{$internal}' tidak tersedia pada entitas ini.";
            }

            if (isset($rule['data_type']) && ! in_array($rule['data_type'], self::DATA_TYPES, true)) {
                $errors["{$prefix}.data_type"][] = 'Tipe data tidak dikenal.';
            }

            if (isset($rule['privacy']) && PrivacyClass::tryFrom((string) $rule['privacy']) === null) {
                $errors["{$prefix}.privacy"][] = 'Klasifikasi privasi tidak dikenal.';
            }

            foreach ($this->steps((string) ($rule['transform'] ?? '')) as [$name, $arg]) {
                if (! in_array($name, ['trim', 'upper', 'lower', 'digits', 'null_if_empty', 'bool_int', 'number', 'date', 'default', 'constant', 'value_map', 'external_ref', 'provider_setting'], true)) {
                    $errors["{$prefix}.transform"][] = "Transformasi '{$name}' tidak dikenal.";
                } elseif ($name === 'external_ref' && count(explode(':', (string) $arg)) !== 2) {
                    $errors["{$prefix}.transform"][] = 'Format external_ref:ENTITAS:OPERASI.';
                } elseif ($name === 'value_map' && ($arg ?? $rule['reference_code'] ?? '') === '') {
                    $errors["{$prefix}.transform"][] = 'value_map memerlukan reference_code atau value_map:CODESET.';
                }
            }

            foreach ($this->ruleNames($rule['validation'] ?? null) as $name) {
                if (! in_array($name, self::ALLOWED_RULES, true)) {
                    $errors["{$prefix}.validation"][] = "Aturan validasi '{$name}' tidak diizinkan.";
                }
            }
        }

        foreach ($keyFields as $keyField) {
            if (! isset($seen[$keyField])) {
                $errors['key_fields'][] = "Kolom kunci {$keyField} harus dipetakan.";
            }
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    /**
     * Simpan mapping. Mengubah mapping ACTIVE tidak menimpa: dibuat versi
     * DRAFT baru; versi aktif tetap dipakai sampai versi baru diaktifkan.
     *
     * @param  array<string, mixed>  $data
     */
    public function save(?IntegrationMapping $mapping, array $data, User $actor): IntegrationMapping
    {
        $providerCode = $mapping->provider_code ?? $data['provider_code'];
        $internal = $mapping->internal_entity ?? $data['internal_entity'];
        $external = $mapping->external_entity ?? $data['external_entity'];
        $fields = array_values($data['fields'] ?? $mapping?->fields ?? []);
        $capability = ProviderCatalog::capability($providerCode, $internal, $external);
        $keyFields = array_values($data['key_fields'] ?? $mapping?->key_fields ?? $capability['key_fields'] ?? []);

        $this->assertDefinition($providerCode, $internal, $external, $fields, $keyFields);

        $attributes = [
            'fields' => $fields,
            'key_fields' => $keyFields,
            'notes' => $data['notes'] ?? $mapping?->notes,
            'api_version' => $data['api_version'] ?? $mapping?->api_version ?? (ProviderCatalog::find($providerCode)['api_version'] ?? null),
            'source_reference' => $data['source_reference'] ?? $mapping?->source_reference ?? ($capability['source'] ?? null),
        ];

        if ($mapping !== null && $mapping->status === MappingStatus::Draft) {
            $mapping->fill($attributes)->save();

            return $mapping;
        }

        return IntegrationMapping::create([
            ...$attributes,
            'provider_code' => $providerCode,
            'internal_entity' => $internal,
            'external_entity' => $external,
            'operation_type' => $capability['operation_type'],
            'external_id_field' => $capability['external_id_field'],
            'version' => $this->nextVersion($providerCode, $internal, $external),
            'status' => MappingStatus::Draft,
            'created_by' => $actor->id,
        ]);
    }

    public function activate(IntegrationMapping $mapping, User $actor): IntegrationMapping
    {
        $this->assertDefinition($mapping->provider_code, $mapping->internal_entity, $mapping->external_entity, (array) $mapping->fields, (array) $mapping->key_fields);

        DB::transaction(function () use ($mapping, $actor): void {
            IntegrationMapping::query()
                ->where('provider_code', $mapping->provider_code)
                ->where('internal_entity', $mapping->internal_entity)
                ->where('external_entity', $mapping->external_entity)
                ->where('status', MappingStatus::Active->value)
                ->whereKeyNot($mapping->id)
                ->update(['status' => MappingStatus::Retired->value, 'updated_at' => Carbon::now()]);

            $mapping->forceFill(['status' => MappingStatus::Active, 'activated_by' => $actor->id, 'activated_at' => Carbon::now()])->save();
        });

        return $mapping;
    }

    public function nextVersion(string $provider, string $internal, string $external): int
    {
        return (int) IntegrationMapping::query()->where('provider_code', $provider)->where('internal_entity', $internal)
            ->where('external_entity', $external)->max('version') + 1;
    }

    /**
     * @param  array<string, mixed>  $rule
     *
     * @throws MappingError
     */
    private function transform(mixed $value, string $pipeline, array $rule, IntegrationMapping $mapping, IntegrationProvider $provider, IntegrationEnvironment $environment): mixed
    {
        foreach ($this->steps($pipeline) as [$name, $arg]) {
            $value = match ($name) {
                'trim' => is_string($value) ? trim($value) : $value,
                'upper' => is_string($value) ? mb_strtoupper($value) : $value,
                'lower' => is_string($value) ? mb_strtolower($value) : $value,
                'digits' => $value === null ? null : (preg_replace('/\D+/', '', (string) $value) ?: null),
                'null_if_empty' => is_string($value) && trim($value) === '' ? null : $value,
                'bool_int' => $value === null ? null : (filter_var($value, FILTER_VALIDATE_BOOLEAN) ? 1 : 0),
                'number' => $value === null || $value === '' ? null : (is_numeric($value) ? round((float) $value, (int) ($arg ?? 0)) : throw new MappingError("Nilai '{$value}' bukan angka.")),
                'date' => $this->date($value, $arg ?? 'Y-m-d'),
                'default' => $value === null || $value === '' ? $arg : $value,
                'constant' => $arg,
                'value_map' => $this->valueMap($value, $arg ?? ($rule['reference_code'] ?? ''), $mapping->provider_code),
                'external_ref' => $this->externalRef($value, (string) $arg, $mapping->provider_code, $environment),
                'provider_setting' => $provider->setting((string) $arg) ?? throw new MappingError("Pengaturan provider '{$arg}' belum diisi."),
                default => throw new MappingError("Transformasi '{$name}' tidak dikenal."),
            };
        }

        return $value;
    }

    /** @return array<int, array{0: string, 1: string|null}> */
    private function steps(string $pipeline): array
    {
        $steps = [];

        foreach (array_filter(array_map('trim', explode('|', $pipeline)), fn ($s) => $s !== '') as $step) {
            [$name, $arg] = array_pad(explode(':', $step, 2), 2, null);
            $steps[] = [$name, $arg];
        }

        return $steps;
    }

    /** @return array<int, string> */
    private function ruleNames(mixed $validation): array
    {
        $rules = is_array($validation) ? $validation : array_filter(explode('|', (string) $validation));

        return array_map(fn ($r) => strtolower(trim(explode(':', (string) $r, 2)[0])), $rules);
    }

    private function date(mixed $value, string $format): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        try {
            return Carbon::parse((string) $value)->format($format);
        } catch (Throwable) {
            throw new MappingError("Tanggal '{$value}' tidak valid.");
        }
    }

    private function valueMap(mixed $value, string $codeSet, string $providerCode): mixed
    {
        if ($value === null || $value === '') {
            return null;
        }

        $internal = is_bool($value) ? ($value ? '1' : '0') : (string) $value;
        $mapped = IntegrationValueMap::query()->where('provider_code', $providerCode)->where('code_set', $codeSet)
            ->where('internal_value', $internal)->where('is_active', true)->value('external_value');

        return $mapped ?? throw new MappingError("Nilai '{$internal}' belum dipetakan pada code set '{$codeSet}' (Mapping Center → Value Map).");
    }

    private function externalRef(mixed $value, string $arg, string $providerCode, IntegrationEnvironment $environment): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        [$entity, $externalEntity] = array_pad(explode(':', $arg, 2), 2, '');
        $ref = IntegrationExternalReference::query()
            ->where('provider_code', $providerCode)->where('environment', $environment->value)
            ->where('internal_entity', $entity)->where('internal_id', (string) $value)
            ->where('external_entity', $externalEntity)->where('status', 'active')
            ->value('external_id');

        return $ref ?? throw new MappingError("Data induk ({$entity} → {$externalEntity}) belum tersinkron ke provider; sinkronkan data induk terlebih dahulu.");
    }

    /**
     * @param  array<string, mixed>  $values
     * @return array<string, array<int, string>>
     */
    private function validate(IntegrationMapping $mapping, array $values): array
    {
        $rules = [];

        foreach ($this->rules($mapping) as $rule) {
            $field = (string) $rule['external_field'];
            $validation = $rule['validation'] ?? [];
            $list = is_array($validation) ? $validation : array_values(array_filter(explode('|', (string) $validation)));
            $list = array_values(array_filter($list, fn ($r) => in_array(strtolower(explode(':', (string) $r, 2)[0]), self::ALLOWED_RULES, true)));
            $rules[str_replace('.', '\.', $field)] = [($rule['required'] ?? false) ? 'required' : 'nullable', ...$list];
        }

        $validator = Validator::make($values, $rules, [
            'required' => 'Wajib diisi (sumber data internal kosong).',
        ]);

        return $validator->fails() ? $validator->errors()->toArray() : [];
    }

    /** @return array<int, array<string, mixed>> */
    public static function sortRecursive(array $value): array
    {
        if (! array_is_list($value)) {
            ksort($value);
        }

        foreach ($value as $k => $v) {
            if (is_array($v)) {
                $value[$k] = self::sortRecursive($v);
            }
        }

        return $value;
    }
}
