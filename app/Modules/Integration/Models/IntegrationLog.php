<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Log teknis panggilan provider; request/response sudah disanitasi (LogSanitizer). */
class IntegrationLog extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    public const UPDATED_AT = null;

    protected $fillable = [
        'university_id', 'provider_code', 'environment', 'integration_sync_record_id', 'correlation_id', 'operation',
        'http_method', 'endpoint', 'status_code', 'duration_ms', 'outcome', 'error_code', 'error_message',
        'request_summary', 'response_summary',
    ];

    protected function casts(): array
    {
        return ['request_summary' => 'array', 'response_summary' => 'array', 'created_at' => 'datetime'];
    }
}
