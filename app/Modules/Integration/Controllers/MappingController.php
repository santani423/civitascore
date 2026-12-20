<?php

namespace Modules\Integration\Controllers;

use App\Support\Http\ApiResponse;
use App\Support\Http\Exceptions\ConflictException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Modules\Academic\Models\AcademicTerm;
use Modules\Academic\Models\Faculty;
use Modules\Academic\Models\StudyProgram;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Enums\PrivacyClass;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationReferenceValue;
use Modules\Integration\Models\IntegrationValueMap;
use Modules\Integration\Services\IntegrationAuditor;
use Modules\Integration\Services\MappingService;
use Modules\Integration\Services\ReferenceDataService;
use Modules\Integration\Services\SyncEngine;
use Modules\Integration\Sources\EntitySourceRegistry;
use Modules\Integration\Support\Presenter;

/** Data Mapping Center: entitas, mapping berversi, value map, data referensi, pratinjau. */
class MappingController extends IntegrationController
{
    public function __construct(
        private readonly MappingService $mappings,
        private readonly EntitySourceRegistry $sources,
        private readonly ReferenceDataService $references,
        private readonly SyncEngine $engine,
        private readonly IntegrationAuditor $auditor,
    ) {}

    public function entities(): JsonResponse
    {
        return ApiResponse::success([
            'entities' => $this->sources->describe(),
            'transforms' => MappingService::TRANSFORMS,
            'validation_rules' => MappingService::ALLOWED_RULES,
            'data_types' => MappingService::DATA_TYPES,
            'privacy_classes' => PrivacyClass::options(),
            // Pilihan filter batch (tenant-scoped) agar admin tidak perlu mengetik UUID.
            'filter_options' => [
                'study_program_id' => StudyProgram::query()->orderBy('name')->get(['id', 'code', 'name'])
                    ->map(fn (StudyProgram $p) => ['value' => $p->id, 'label' => trim(($p->code ? $p->code.' — ' : '').$p->name)])->values(),
                'faculty_id' => Faculty::query()->orderBy('name')->get(['id', 'name'])->map(fn (Faculty $f) => ['value' => $f->id, 'label' => $f->name])->values(),
                'academic_term_id' => AcademicTerm::query()->orderByDesc('academic_year')->orderByDesc('semester')->limit(40)->get()
                    ->map(fn (AcademicTerm $t) => ['value' => $t->id, 'label' => $t->label().($t->is_current ? ' (aktif)' : '')])->values(),
            ],
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $query = IntegrationMapping::query()
            ->when($request->filled('provider_code'), fn ($q) => $q->where('provider_code', $request->string('provider_code')))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')))
            ->when($request->filled('internal_entity'), fn ($q) => $q->where('internal_entity', $request->string('internal_entity')))
            ->orderBy('provider_code')->orderBy('internal_entity')->orderByDesc('version');

        return $this->paginate($query, $request, fn (IntegrationMapping $m) => Presenter::mapping($m), 50);
    }

    public function show(IntegrationMapping $mapping): JsonResponse
    {
        $source = $this->sources->has($mapping->internal_entity) ? $this->sources->get($mapping->internal_entity) : null;

        return ApiResponse::success([
            ...Presenter::mapping($mapping, detail: true),
            'internal_fields' => $source?->fields() ?? [],
            'filters' => $source?->filters() ?? [],
            'versions' => IntegrationMapping::query()->where('provider_code', $mapping->provider_code)->where('internal_entity', $mapping->internal_entity)
                ->where('external_entity', $mapping->external_entity)->orderByDesc('version')->get()->map(fn ($m) => Presenter::mapping($m))->values(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'provider_code' => ['required', 'string', Rule::in(ProviderCatalog::codes())],
            'internal_entity' => ['required', 'string', 'max:60'],
            'external_entity' => ['required', 'string', 'max:100'],
            ...$this->fieldRules(required: true),
        ]);

        $mapping = $this->mappings->save(null, $data, $this->user($request));
        $this->auditor->record('mapping.created', $mapping->provider_code, $mapping, ['version' => $mapping->version, 'internal_entity' => $mapping->internal_entity, 'external_entity' => $mapping->external_entity]);

        return ApiResponse::success(Presenter::mapping($mapping, detail: true), 'Mapping draft dibuat.', status: 201);
    }

    public function update(Request $request, IntegrationMapping $mapping): JsonResponse
    {
        if ($mapping->status === MappingStatus::Retired) {
            throw new ConflictException('Mapping versi lama (retired) tidak dapat diubah.', 'MAPPING_RETIRED');
        }

        $data = $request->validate($this->fieldRules(required: false));
        $saved = $this->mappings->save($mapping, $data, $this->user($request));
        $newVersion = $saved->id !== $mapping->id;
        $this->auditor->record($newVersion ? 'mapping.versioned' : 'mapping.updated', $saved->provider_code, $saved, ['version' => $saved->version, 'from_version' => $mapping->version]);

        return ApiResponse::success(Presenter::mapping($saved, detail: true), $newVersion
            ? "Versi {$saved->version} (draft) dibuat; versi aktif tetap dipakai sampai versi baru diaktifkan."
            : 'Mapping draft diperbarui.');
    }

    public function activate(Request $request, IntegrationMapping $mapping): JsonResponse
    {
        if ($mapping->status !== MappingStatus::Draft) {
            throw new ConflictException('Hanya mapping draft yang dapat diaktifkan.', 'MAPPING_NOT_DRAFT');
        }

        $this->mappings->activate($mapping, $this->user($request));
        $this->auditor->record('mapping.activated', $mapping->provider_code, $mapping, ['version' => $mapping->version, 'internal_entity' => $mapping->internal_entity, 'external_entity' => $mapping->external_entity]);

        return ApiResponse::success(Presenter::mapping($mapping->refresh(), detail: true), 'Mapping diaktifkan; versi aktif sebelumnya dipensiunkan.');
    }

    public function preview(Request $request, IntegrationMapping $mapping): JsonResponse
    {
        $data = $request->validate(['filters' => ['nullable', 'array'], 'limit' => ['nullable', 'integer', 'between:1,100']]);
        $provider = $this->provider($mapping->provider_code);

        return ApiResponse::success($this->engine->preview($provider, $mapping, $this->filters($mapping, $data['filters'] ?? []), (int) ($data['limit'] ?? 20)));
    }

    public function codeSets(string $code): JsonResponse
    {
        $provider = $this->provider($code);
        $catalog = ProviderCatalog::get($code);
        $sets = [];

        foreach ($this->references->codeSets($provider) as $name => $definition) {
            $sets[] = [
                'code_set' => $name, 'operation' => $definition['operation'], 'value_field' => $definition['value_field'], 'source' => $definition['source'],
                'internal_source' => $definition['internal_source'], 'pullable' => true,
                'reference_count' => IntegrationReferenceValue::query()->where('provider_code', $code)->where('environment', $provider->environment->value)->where('code_set', $name)->count(),
                'mapped_count' => IntegrationValueMap::query()->where('provider_code', $code)->where('code_set', $name)->where('is_active', true)->count(),
            ];
        }

        foreach ($catalog['static_code_sets'] ?? [] as $name => $definition) {
            $sets[] = [
                'code_set' => $name, 'operation' => null, 'value_field' => null, 'source' => $definition['source'], 'internal_source' => $definition['internal_source'], 'pullable' => false,
                'reference_count' => count($definition['values']),
                'mapped_count' => IntegrationValueMap::query()->where('provider_code', $code)->where('code_set', $name)->where('is_active', true)->count(),
            ];
        }

        return ApiResponse::success($sets);
    }

    public function codeSet(string $code, string $codeSet): JsonResponse
    {
        $provider = $this->provider($code);
        $catalog = ProviderCatalog::get($code);
        $definition = $catalog['reference_sets'][$codeSet] ?? $catalog['static_code_sets'][$codeSet] ?? throw new ConflictException('Code set tidak dikenal.', 'UNKNOWN_CODE_SET');

        $external = isset($catalog['static_code_sets'][$codeSet])
            ? array_map(fn ($v, $l) => ['value' => (string) $v, 'label' => $l], array_keys($definition['values']), $definition['values'])
            : IntegrationReferenceValue::query()->where('provider_code', $code)->where('environment', $provider->environment->value)->where('code_set', $codeSet)
                ->orderBy('external_label')->limit(5000)->get()->map(fn ($r) => ['value' => $r->external_value, 'label' => $r->external_label, 'fetched_at' => $r->fetched_at?->toIso8601String()])->all();

        return ApiResponse::success([
            'code_set' => $codeSet,
            'source' => $definition['source'] ?? null,
            'internal_values' => $this->references->internalValues($definition['internal_source'] ?? null),
            'external_values' => $external,
            'maps' => IntegrationValueMap::query()->where('provider_code', $code)->where('code_set', $codeSet)->orderBy('internal_value')->get()
                ->map(fn (IntegrationValueMap $m) => ['id' => $m->id, 'internal_value' => $m->internal_value, 'external_value' => $m->external_value, 'external_label' => $m->external_label, 'is_active' => $m->is_active, 'notes' => $m->notes])->values(),
        ]);
    }

    public function pullCodeSet(Request $request, string $code, string $codeSet): JsonResponse
    {
        $count = $this->references->pull($this->provider($code), $codeSet, $this->user($request));

        return ApiResponse::success(['rows' => $count], "{$count} nilai referensi ditarik dari provider.");
    }

    public function saveValueMaps(Request $request, string $code, string $codeSet): JsonResponse
    {
        $catalog = ProviderCatalog::get($code);

        if (! isset($catalog['reference_sets'][$codeSet]) && ! isset($catalog['static_code_sets'][$codeSet])) {
            throw new ConflictException('Code set tidak dikenal.', 'UNKNOWN_CODE_SET');
        }

        $data = $request->validate([
            'maps' => ['required', 'array', 'max:500'],
            'maps.*.internal_value' => ['required', 'string', 'max:100'],
            'maps.*.external_value' => ['nullable', 'string', 'max:100'],
            'maps.*.external_label' => ['nullable', 'string', 'max:255'],
            'maps.*.notes' => ['nullable', 'string', 'max:500'],
        ]);

        $saved = 0;
        $removed = 0;

        foreach ($data['maps'] as $row) {
            if (($row['external_value'] ?? '') === '') {
                $removed += IntegrationValueMap::query()->where('provider_code', $code)->where('code_set', $codeSet)->where('internal_value', $row['internal_value'])->delete();

                continue;
            }

            IntegrationValueMap::query()->updateOrCreate(
                ['provider_code' => $code, 'code_set' => $codeSet, 'internal_value' => $row['internal_value']],
                ['external_value' => $row['external_value'], 'external_label' => $row['external_label'] ?? null, 'notes' => $row['notes'] ?? null, 'is_active' => true, 'updated_by' => $this->user($request)->id],
            );
            $saved++;
        }

        $this->auditor->record('value_map.saved', $code, null, ['code_set' => $codeSet, 'saved' => $saved, 'removed' => $removed]);

        return ApiResponse::success(['saved' => $saved, 'removed' => $removed], 'Value map disimpan.');
    }

    /** @return array<string, array<int, mixed>> */
    private function fieldRules(bool $required): array
    {
        $presence = $required ? 'required' : 'sometimes';

        return [
            'fields' => [$presence, 'array', 'min:1', 'max:80'],
            'fields.*.internal_field' => ['nullable', 'string', 'max:60'],
            'fields.*.external_field' => ['required', 'string', 'max:80'],
            'fields.*.data_type' => ['nullable', Rule::in(MappingService::DATA_TYPES)],
            'fields.*.required' => ['boolean'],
            'fields.*.transform' => ['nullable', 'string', 'max:255'],
            'fields.*.reference_code' => ['nullable', 'string', 'max:60'],
            'fields.*.validation' => ['nullable', 'string', 'max:255'],
            'fields.*.source_of_truth' => ['nullable', 'string', 'max:120'],
            'fields.*.privacy' => ['nullable', Rule::enum(PrivacyClass::class)],
            'fields.*.description' => ['nullable', 'string', 'max:500'],
            'key_fields' => ['sometimes', 'array', 'max:5'],
            'key_fields.*' => ['string', 'max:80'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'api_version' => ['sometimes', 'nullable', 'string', 'max:40'],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:500'],
        ];
    }

    /**
     * Hanya filter yang didukung entity source yang diteruskan.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    private function filters(IntegrationMapping $mapping, array $filters): array
    {
        $allowed = $this->sources->has($mapping->internal_entity) ? $this->sources->get($mapping->internal_entity)->filters() : [];

        return array_filter(array_intersect_key($filters, array_flip($allowed)), fn ($v) => $v !== null && $v !== '' && $v !== []);
    }
}
