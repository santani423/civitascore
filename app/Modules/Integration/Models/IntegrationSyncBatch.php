<?php

namespace Modules\Integration\Models;

use App\Models\User;
use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Enums\SyncStatus;

/**
 * @property string $id
 * @property string $integration_provider_id
 * @property string $provider_code
 * @property IntegrationEnvironment $environment
 * @property string $internal_entity
 * @property string $external_entity
 * @property OperationType $operation_type
 * @property string|null $integration_mapping_id
 * @property SyncStatus $status
 * @property string $correlation_id
 * @property string|null $created_by
 */
class IntegrationSyncBatch extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'integration_provider_id', 'provider_code', 'environment', 'internal_entity', 'external_entity',
        'operation_type', 'integration_mapping_id', 'mapping_version', 'api_version', 'trigger', 'status', 'correlation_id',
        'selection', 'total_records', 'valid_records', 'invalid_records', 'skipped_records', 'synced_records',
        'failed_records', 'created_by', 'submitted_at', 'approved_by', 'approved_at', 'decision_note', 'queued_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'environment' => IntegrationEnvironment::class,
            'operation_type' => OperationType::class,
            'status' => SyncStatus::class,
            'selection' => 'array',
            'submitted_at' => 'datetime',
            'approved_at' => 'datetime',
            'queued_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<IntegrationProvider, $this> */
    public function provider(): BelongsTo
    {
        return $this->belongsTo(IntegrationProvider::class, 'integration_provider_id');
    }

    /** @return BelongsTo<IntegrationMapping, $this> */
    public function mapping(): BelongsTo
    {
        return $this->belongsTo(IntegrationMapping::class, 'integration_mapping_id');
    }

    /** @return HasMany<IntegrationSyncRecord, $this> */
    public function records(): HasMany
    {
        return $this->hasMany(IntegrationSyncRecord::class);
    }

    /** @return HasMany<IntegrationApproval, $this> */
    public function approvals(): HasMany
    {
        return $this->hasMany(IntegrationApproval::class);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return BelongsTo<User, $this> */
    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
