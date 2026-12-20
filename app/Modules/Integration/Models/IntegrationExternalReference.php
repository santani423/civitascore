<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Modules\Integration\Enums\IntegrationEnvironment;

/**
 * ID record di sistem provider untuk record internal tertentu. Status:
 * active | stale (data lokal berubah sejak sinkron) | conflict.
 *
 * @property string $internal_entity
 * @property string $internal_id
 * @property string $external_entity
 * @property string $external_id
 * @property string|null $payload_hash
 * @property string $status
 * @property IntegrationEnvironment $environment
 */
class IntegrationExternalReference extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'provider_code', 'environment', 'internal_entity', 'internal_id', 'external_entity', 'external_id',
        'payload_hash', 'status', 'last_sync_record_id', 'last_synced_at', 'verified_at', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'environment' => IntegrationEnvironment::class,
            'last_synced_at' => 'datetime',
            'verified_at' => 'datetime',
            'metadata' => 'array',
        ];
    }
}
