<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Modules\Integration\Enums\AccessStatus;
use Modules\Integration\Enums\ConnectionStatus;
use Modules\Integration\Enums\IntegrationEnvironment;

/**
 * Konfigurasi satu provider nasional untuk satu universitas. Tidak memuat
 * rahasia apa pun — kredensial ada di IntegrationCredential.
 *
 * @property string $id
 * @property string $university_id
 * @property string $code
 * @property IntegrationEnvironment $environment
 * @property string|null $sandbox_base_url
 * @property string|null $production_base_url
 * @property string|null $api_version
 * @property AccessStatus $access_status
 * @property ConnectionStatus $connection_status
 * @property bool $is_enabled
 * @property int $timeout_seconds
 * @property int $retry_max_attempts
 * @property array<int, int>|null $retry_backoff_seconds
 * @property int $rate_limit_per_minute
 * @property int|null $token_ttl_minutes
 * @property array<int, string>|null $scopes
 * @property array<string, mixed>|null $settings
 */
class IntegrationProvider extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'code', 'environment', 'sandbox_base_url', 'production_base_url', 'api_version',
        'access_status', 'access_note', 'connection_status', 'is_enabled', 'timeout_seconds', 'retry_max_attempts',
        'retry_backoff_seconds', 'rate_limit_per_minute', 'token_ttl_minutes', 'scopes', 'permission_note',
        'provider_owner', 'integration_admin_id', 'settings', 'last_health_check_at', 'last_health_status',
        'last_health_message', 'last_successful_sync_at',
    ];

    protected function casts(): array
    {
        return [
            'environment' => IntegrationEnvironment::class,
            'access_status' => AccessStatus::class,
            'connection_status' => ConnectionStatus::class,
            'is_enabled' => 'boolean',
            'timeout_seconds' => 'integer',
            'retry_max_attempts' => 'integer',
            'retry_backoff_seconds' => 'array',
            'rate_limit_per_minute' => 'integer',
            'token_ttl_minutes' => 'integer',
            'scopes' => 'array',
            'settings' => 'array',
            'last_health_check_at' => 'datetime',
            'last_successful_sync_at' => 'datetime',
        ];
    }

    public function baseUrl(?IntegrationEnvironment $environment = null): ?string
    {
        $environment ??= $this->environment;
        $url = $environment === IntegrationEnvironment::Production ? $this->production_base_url : $this->sandbox_base_url;

        return $url !== null && trim($url) !== '' ? rtrim(trim($url), '/') : null;
    }

    public function setting(string $key, mixed $default = null): mixed
    {
        return data_get($this->settings ?? [], $key, $default);
    }

    /** @return HasMany<IntegrationCredential, $this> */
    public function credentials(): HasMany
    {
        return $this->hasMany(IntegrationCredential::class);
    }

    /** @return HasMany<IntegrationSyncBatch, $this> */
    public function batches(): HasMany
    {
        return $this->hasMany(IntegrationSyncBatch::class);
    }
}
