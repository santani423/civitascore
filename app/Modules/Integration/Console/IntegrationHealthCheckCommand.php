<?php

namespace Modules\Integration\Console;

use Illuminate\Console\Command;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Services\HealthCheckService;
use Modules\Integration\Support\AsTenant;

/** Uji koneksi terjadwal untuk provider yang AKTIF (tidak menyentuh provider nonaktif). */
class IntegrationHealthCheckCommand extends Command
{
    protected $signature = 'integration:health-check';

    protected $description = 'Menguji koneksi provider integrasi yang aktif.';

    public function handle(HealthCheckService $health): int
    {
        $providers = IntegrationProvider::query()->withoutGlobalScopes()->where('is_enabled', true)->get();

        foreach ($providers as $provider) {
            $result = AsTenant::run($provider->university_id, fn () => $health->check($provider, trigger: 'scheduled'));
            $this->line(sprintf('%s [%s]: %s', $provider->code, $provider->environment->value, $result->ok ? 'OK' : $result->errorCode?->value));
        }

        return self::SUCCESS;
    }
}
