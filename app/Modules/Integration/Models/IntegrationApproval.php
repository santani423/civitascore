<?php

namespace Modules\Integration\Models;

use App\Models\User;
use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Jejak keputusan atas batch (submitted/approved/rejected/cancelled). */
class IntegrationApproval extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    public const UPDATED_AT = null;

    protected $fillable = ['university_id', 'integration_sync_batch_id', 'action', 'actor_id', 'note'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
