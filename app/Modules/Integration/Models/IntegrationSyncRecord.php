<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Enums\SyncStatus;

/**
 * Satu record yang akan/sudah dikirim ke provider. `payload` terenkripsi
 * karena memuat data pribadi; API hanya mengembalikannya tersamar.
 *
 * @property string $id
 * @property string $university_id
 * @property string $integration_sync_batch_id
 * @property string $provider_code
 * @property IntegrationEnvironment $environment
 * @property string $internal_entity
 * @property string $internal_id
 * @property string|null $internal_label
 * @property string $external_entity
 * @property OperationType $operation_type
 * @property SyncStatus $status
 * @property string|null $payload_hash
 * @property array<string, mixed>|null $payload
 * @property array<string, mixed>|null $key_payload
 * @property array<int, array<string, string>>|null $validation_errors
 * @property string $idempotency_key
 * @property int $attempts
 * @property Carbon|null $next_attempt_at
 * @property string|null $external_id
 */
class IntegrationSyncRecord extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'integration_sync_batch_id', 'provider_code', 'environment', 'internal_entity', 'internal_id',
        'internal_label', 'external_entity', 'operation_type', 'status', 'payload_hash', 'payload', 'key_payload',
        'validation_errors', 'idempotency_key', 'duplicate_of_id', 'attempts', 'next_attempt_at', 'last_error_code',
        'last_error_message', 'external_id', 'response_summary', 'correlation_id', 'api_version', 'sent_at',
        'accepted_at', 'synced_at',
    ];

    protected $hidden = ['payload'];

    protected function casts(): array
    {
        return [
            'environment' => IntegrationEnvironment::class,
            'operation_type' => OperationType::class,
            'status' => SyncStatus::class,
            'payload' => 'encrypted:array',
            'key_payload' => 'array',
            'validation_errors' => 'array',
            'attempts' => 'integer',
            'next_attempt_at' => 'datetime',
            'response_summary' => 'array',
            'sent_at' => 'datetime',
            'accepted_at' => 'datetime',
            'synced_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<IntegrationSyncBatch, $this> */
    public function batch(): BelongsTo
    {
        return $this->belongsTo(IntegrationSyncBatch::class, 'integration_sync_batch_id');
    }

    /** @return HasMany<IntegrationLog, $this> */
    public function logs(): HasMany
    {
        return $this->hasMany(IntegrationLog::class);
    }
}
