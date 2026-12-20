<?php

namespace Modules\Admission\Outbox\Handlers;

use Illuminate\Support\Facades\Log;
use Modules\Admission\Models\OutboxEvent;
use Modules\Admission\Outbox\OutboxHandler;
use Modules\FileManagement\Contracts\VirusScanner;
use Modules\FileManagement\Enums\FileUploadStatus;
use Modules\FileManagement\Models\FileUpload;

/**
 * Pemindaian ulang berkas yang tertunda karena pemindai tidak tersedia
 * (audit temuan 11). Pemindai masih tidak tersedia → exception → outbox
 * mencoba ulang dengan jeda; berkas tetap `scanning` (tidak dapat diunduh,
 * tidak dihitung lengkap) sampai ada putusan.
 */
class DocumentScanHandler implements OutboxHandler
{
    public function __construct(private readonly VirusScanner $scanner) {}

    public function handle(OutboxEvent $event): void
    {
        $upload = FileUpload::query()->find(((array) $event->payload)['file_upload_id'] ?? null);

        if ($upload === null || $upload->status !== FileUploadStatus::Scanning) {
            return; // sudah diputus / dihapus — idempoten
        }

        $clean = $this->scanner->scan($upload);
        $upload->update(['status' => $clean ? FileUploadStatus::Clean : FileUploadStatus::Rejected]);

        if (! $clean) {
            // Berkas pendaftar ditolak setelah tertunda: tetap tidak dapat diakses; verifikator melihat
            // status pemindaian "rejected" pada versi dokumen dan meminta unggah ulang.
            Log::warning('[pmb-scan] Berkas ditolak pemindaian tertunda.', ['file_upload_id' => $upload->getKey()]);
        }
    }
}
