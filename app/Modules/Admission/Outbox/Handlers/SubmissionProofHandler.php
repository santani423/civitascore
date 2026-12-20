<?php

namespace Modules\Admission\Outbox\Handlers;

use Modules\Admission\Models\Application;
use Modules\Admission\Models\OutboxEvent;
use Modules\Admission\Outbox\OutboxHandler;
use Modules\Admission\Services\Application\SubmissionProofService;

/** Bukti pendaftaran PDF + QR setelah formulir dikirim (termasuk kirim ulang revisi). */
class SubmissionProofHandler implements OutboxHandler
{
    public function __construct(private readonly SubmissionProofService $proofs) {}

    public function handle(OutboxEvent $event): void
    {
        $application = Application::query()->find($event->payload['application_id'] ?? null);

        if ($application === null) {
            return;
        }

        $this->proofs->generate($application);
    }
}
