<?php

namespace Modules\Integration\Console;

use Illuminate\Console\Command;
use Modules\Integration\Services\SyncEngine;
use Throwable;

/**
 * Jaring pengaman antrean (dijadwalkan tiap menit): memproses record yang
 * jatuh tempo (QUEUED/RETRY_WAIT) dan memindahkan record SENT yang lease-nya
 * habis ke NEEDS_MANUAL_REVIEW. Berguna di hosting tanpa worker permanen.
 */
class IntegrationProcessCommand extends Command
{
    protected $signature = 'integration:process {--limit=200}';

    protected $description = 'Memproses antrean sinkronisasi integrasi yang jatuh tempo.';

    public function handle(SyncEngine $engine): int
    {
        $stale = $engine->recoverStale();
        $processed = 0;

        foreach ($engine->dueRecordIds((int) $this->option('limit')) as $id) {
            try {
                $engine->processRecord($id);
                $processed++;
            } catch (Throwable $e) {
                report($e);
            }
        }

        $this->info("Diproses: {$processed}; dipindah ke tinjauan manual (lease habis): {$stale}.");

        return self::SUCCESS;
    }
}
