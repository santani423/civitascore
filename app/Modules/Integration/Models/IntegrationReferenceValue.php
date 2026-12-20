<?php

namespace Modules\Integration\Models;

use App\Support\Scoping\ScopesToInstitution;
use App\Support\Tenancy\TenantScoped;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Nilai referensi yang ditarik dari provider (bukan data pribadi). */
class IntegrationReferenceValue extends Model implements ScopesToInstitution
{
    use HasUlids, TenantScoped;

    protected $fillable = [
        'university_id', 'provider_code', 'environment', 'code_set', 'external_value', 'external_label', 'raw', 'fetched_at',
    ];

    protected function casts(): array
    {
        return ['raw' => 'array', 'fetched_at' => 'datetime'];
    }
}
