<?php

namespace Modules\Integration\Jobs;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Modules\Integration\Services\SyncEngine;

/**
 * Proses satu record sinkronisasi. Retry diatur SyncEngine (backoff per
 * provider), bukan oleh antrean — sehingga $tries = 1. Payload job hanya ID,
 * tidak pernah data/kredensial.
 */
class ProcessSyncRecord implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public int $timeout = 180;

    public function __construct(public readonly string $recordId, public readonly string $universityId) {}

    public function handle(SyncEngine $engine): void
    {
        $engine->processRecord($this->recordId);
    }
}
