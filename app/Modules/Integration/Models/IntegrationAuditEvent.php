<?php

namespace Modules\Integration\Models;

use App\Models\User;
use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Jejak audit domain integrasi (konfigurasi, kredensial, mapping,
 * sinkronisasi). Perubahan kredensial juga dicatat ke audit_logs pusat.
 */
class IntegrationAuditEvent extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    public const UPDATED_AT = null;

    protected $fillable = [
        'university_id', 'provider_code', 'event', 'subject_type', 'subject_id', 'actor_id', 'context', 'correlation_id',
        'ip_address', 'user_agent',
    ];

    protected function casts(): array
    {
        return ['context' => 'array', 'created_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
