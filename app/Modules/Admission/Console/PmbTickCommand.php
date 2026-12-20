<?php

namespace Modules\Admission\Console;

use App\Support\Tenancy\TenantContext;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Modules\Admission\Outbox\OutboxProcessor;
use Modules\Admission\Services\Announcement\PublicationService;
use Modules\Admission\Services\Assessment\AssessmentSessionService;
use Modules\Admission\Services\Configuration\PeriodService;
use Modules\Admission\Services\Conversion\ConversionService;
use Modules\Admission\Services\Exam\CbtService;
use Modules\Admission\Services\Payment\PaymentService;
use Modules\Admission\Services\Payment\WebhookService;
use Modules\Admission\Services\Verification\VerificationService;
use Modules\Tenancy\Models\University;
use Throwable;

/**
 * Job tiap menit: publikasi terjadwal (FR-ANN-03), outbox, konversi,
 * callback tertunda, polling transaksi (F.4 aturan 6), kedaluwarsa transaksi,
 * klaim verifikasi kedaluwarsa, status gelombang, auto-submit CBT, dan penutupan
 * sesi asesmen One Atma Talent yang melewati batas waktu.
 */
class PmbTickCommand extends Command
{
    protected $signature = 'pmb:tick';

    protected $description = 'Menjalankan pekerjaan berkala PMB (tiap menit).';

    /** Heartbeat untuk `pmb:readiness`: kapan terakhir berjalan & langkah yang gagal. */
    public const HEARTBEAT_KEY = 'pmb:tick:heartbeat';

    /** @var array<string, string> */
    private array $errors = [];

    public function handle(TenantContext $tenant): int
    {
        $steps = [
            'publikasi' => fn () => app(PublicationService::class)->publishDue(),
            'outbox' => fn () => app(OutboxProcessor::class)->processPending(200),
            'konversi' => fn () => app(ConversionService::class)->processPending(50),
            'callback' => fn () => app(WebhookService::class)->retryPending(),
            'polling' => fn () => app(PaymentService::class)->pollPending(),
            'pembatalan gateway' => fn () => app(PaymentService::class)->pollUnconfirmedCancellations(),
            'kedaluwarsa transaksi' => fn () => app(PaymentService::class)->expireOverdueTransactions(),
        ];

        foreach ($steps as $label => $step) {
            $this->runStep($label, $step);
        }

        foreach (University::query()->where('is_active', true)->pluck('id') as $universityId) {
            $tenant->setUniversityId((string) $universityId);

            $this->runStep("klaim verifikasi [{$universityId}]", fn () => app(VerificationService::class)->expireClaims());
            $this->runStep("status gelombang [{$universityId}]", fn () => app(PeriodService::class)->refreshWaveStatuses());
            $this->runStep("cbt [{$universityId}]", fn () => app(CbtService::class)->autoSubmitExpired());
            // One Atma Talent: sesi asesmen yang melewati batas waktu ditutup (docs/one-atma-talent/04). Idempoten per sesi.
            $this->runStep("expirasi asesmen [{$universityId}]", fn () => app(AssessmentSessionService::class)->expireDue());
        }

        $tenant->setUniversityId(null);

        Cache::forever(self::HEARTBEAT_KEY, ['at' => now()->toIso8601String(), 'errors' => $this->errors]);

        return self::SUCCESS;
    }

    private function runStep(string $label, callable $step): void
    {
        try {
            $result = $step();
            $this->line("{$label}: ".(is_scalar($result) ? $result : json_encode($result)));
        } catch (Throwable $e) {
            report($e);
            $this->errors[$label] = mb_substr($e->getMessage(), 0, 300);
            $this->error("{$label}: {$e->getMessage()}");
        }
    }
}
