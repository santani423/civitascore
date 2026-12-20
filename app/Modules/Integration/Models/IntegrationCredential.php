<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Modules\Integration\Enums\CredentialStatus;
use Modules\Integration\Enums\CredentialType;
use Modules\Integration\Enums\IntegrationEnvironment;

/**
 * Kredensial provider (terenkripsi APP_KEY). `secret_payload` dan
 * `access_token` sengaja $hidden: tidak pernah ikut toArray()/JSON, dan
 * AuditLogService membuang atribut $hidden dari jejak audit.
 *
 * @property string $id
 * @property string $integration_provider_id
 * @property IntegrationEnvironment $environment
 * @property CredentialType $credential_type
 * @property array<string, string>|null $secret_payload
 * @property array<string, string>|null $masked_hint
 * @property int $version
 * @property CredentialStatus $status
 * @property string|null $access_token
 * @property Carbon|null $token_expires_at
 * @property Carbon|null $expires_at
 */
class IntegrationCredential extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'integration_provider_id', 'environment', 'credential_type', 'label', 'secret_payload',
        'masked_hint', 'version', 'status', 'access_token', 'token_expires_at', 'expires_at', 'last_used_at',
        'created_by', 'rotated_from_id', 'revoked_at', 'revoked_by', 'revoke_reason',
    ];

    protected $hidden = ['secret_payload', 'access_token'];

    protected function casts(): array
    {
        return [
            'environment' => IntegrationEnvironment::class,
            'credential_type' => CredentialType::class,
            'secret_payload' => 'encrypted:array',
            'masked_hint' => 'array',
            'version' => 'integer',
            'status' => CredentialStatus::class,
            'access_token' => 'encrypted',
            'token_expires_at' => 'datetime',
            'expires_at' => 'datetime',
            'last_used_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<IntegrationProvider, $this> */
    public function provider(): BelongsTo
    {
        return $this->belongsTo(IntegrationProvider::class, 'integration_provider_id');
    }
}
