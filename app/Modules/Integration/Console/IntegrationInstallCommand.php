<?php

namespace Modules\Integration\Console;

use App\Support\Tenancy\TenantContext;
use Illuminate\Console\Command;
use Modules\Integration\Services\DefaultMappings;
use Modules\Integration\Services\ProviderRegistry;
use Modules\Tenancy\Models\University;

/**
 * Menyiapkan registry provider + mapping DRAFT per kampus. Semua provider
 * dibuat NONAKTIF tanpa kredensial dan tanpa URL production. Aman diulang;
 * tidak mengubah konfigurasi yang sudah ada dan tidak menghubungi provider.
 */
class IntegrationInstallCommand extends Command
{
    protected $signature = 'integration:install {university? : kode universitas (kosong = semua)}';

    protected $description = 'Menyiapkan registry provider nasional & mapping awal (DRAFT) untuk Integration Center.';

    public function handle(TenantContext $tenant, ProviderRegistry $registry, DefaultMappings $defaults): int
    {
        $universities = University::query()->when($this->argument('university'), fn ($q, $code) => $q->where('code', $code))->get();

        foreach ($universities as $university) {
            $tenant->setUniversityId($university->id);
            $providers = $registry->ensureProviders()->count();
            $result = $defaults->install();
            $this->info("Integrasi siap untuk {$university->name}: {$providers} provider, {$result['mappings']} mapping draft baru, {$result['value_maps']} value map baru.");
        }

        $tenant->setUniversityId(null);

        return self::SUCCESS;
    }
}
