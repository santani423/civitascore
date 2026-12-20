<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Enums\OperationType;

/**
 * Mapping field berversi. `fields` = daftar aturan (lihat MappingService
 * untuk skema): internal_field, external_field, data_type, required,
 * transform, reference_code, validation, source_of_truth, privacy.
 *
 * @property string $id
 * @property string $provider_code
 * @property string $internal_entity
 * @property string $external_entity
 * @property OperationType $operation_type
 * @property int $version
 * @property MappingStatus $status
 * @property string|null $api_version
 * @property string|null $external_id_field
 * @property array<int, string>|null $key_fields
 * @property array<int, array<string, mixed>> $fields
 * @property string|null $created_by
 */
class IntegrationMapping extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'provider_code', 'internal_entity', 'external_entity', 'operation_type', 'version', 'status',
        'api_version', 'external_id_field', 'key_fields', 'fields', 'notes', 'source_reference', 'created_by',
        'activated_by', 'activated_at',
    ];

    protected function casts(): array
    {
        return [
            'operation_type' => OperationType::class,
            'version' => 'integer',
            'status' => MappingStatus::class,
            'key_fields' => 'array',
            'fields' => 'array',
            'activated_at' => 'datetime',
        ];
    }
}
