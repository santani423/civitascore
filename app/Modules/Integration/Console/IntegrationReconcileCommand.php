<?php

namespace Modules\Integration\Console;

use Illuminate\Console\Command;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Services\ReconciliationService;
use Modules\Integration\Support\AsTenant;

/** Rekonsiliasi harian (lokal vs external ref) untuk provider aktif. Tidak menimpa data. */
class IntegrationReconcileCommand extends Command
{
    protected $signature = 'integration:reconcile {--provider= : kode provider}';

    protected $description = 'Merekonsiliasi data kampus dengan referensi eksternal yang sudah tersinkron.';

    public function handle(ReconciliationService $reconciliation): int
    {
        $providers = IntegrationProvider::query()->withoutGlobalScopes()->where('is_enabled', true)
            ->when($this->option('provider'), fn ($q, $code) => $q->where('code', $code))->get();

        foreach ($providers as $provider) {
            $result = AsTenant::run($provider->university_id, fn () => $reconciliation->run($provider));
            $this->line(sprintf('%s: diperiksa %d, sesuai %d, berubah %d, orphan %d.', $provider->code, $result['checked'], $result['in_sync'], $result['stale'], $result['orphan']));
        }

        return self::SUCCESS;
    }
}
