<?php

namespace Modules\Admission\Console;

use Illuminate\Console\Command;
use Modules\Admission\Support\SystemReadiness;
use Modules\Tenancy\Models\University;

/**
 * Gerbang kesiapan produksi PMB: `php artisan pmb:readiness [--json]`.
 * Keluar dengan kode 1 bila ada pemeriksaan berstatus fail (untuk CI/deploy).
 * Tidak menampilkan nilai secret.
 */
class PmbReadinessCommand extends Command
{
    protected $signature = 'pmb:readiness {--json : Keluaran JSON} {--university= : Kode/slug/ID universitas untuk pemeriksaan per tenant (modul PMB, outbox)}';

    protected $description = 'Memeriksa kesiapan operasional PMB (CAPTCHA, SMTP, cron, outbox, penyimpanan, dll.).';

    public function handle(SystemReadiness $readiness): int
    {
        $universityId = null;

        if (filled($ref = $this->option('university'))) {
            $universityId = University::query()->where('id', $ref)->orWhere('code', $ref)->orWhere('slug', $ref)->value('id');

            if ($universityId === null) {
                $this->error("Universitas '{$ref}' tidak ditemukan.");

                return self::FAILURE;
            }
        }

        $result = $readiness->run($universityId);

        if ($this->option('json')) {
            $this->line((string) json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        } else {
            $this->table(['Status', 'Pemeriksaan', 'Keterangan'], array_map(
                fn (array $c): array => [strtoupper($c['status']), $c['label'], $c['message']],
                $result['checks'],
            ));
            $this->line(sprintf('ok: %d · warn: %d · fail: %d', $result['summary']['ok'], $result['summary']['warn'], $result['summary']['fail']));
        }

        return $result['ready'] ? self::SUCCESS : self::FAILURE;
    }
}
