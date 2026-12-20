<?php

namespace Modules\Integration\Enums;

/**
 * Status sinkronisasi per record (dan ringkasan per batch). Nilai sengaja
 * huruf besar persis seperti daftar status di docs/integrasi/10. SYNCED
 * hanya boleh diberikan setelah provider memberi respons sukses yang valid
 * DAN ID referensi eksternal tersimpan (lihat SyncEngine::markAccepted()).
 */
enum SyncStatus: string
{
    case LocalDraft = 'LOCAL_DRAFT';
    case Validated = 'VALIDATED';
    case PendingApproval = 'PENDING_APPROVAL';
    case Approved = 'APPROVED';
    case Queued = 'QUEUED';
    case Sent = 'SENT';
    case Accepted = 'ACCEPTED';
    case Synced = 'SYNCED';
    case Rejected = 'REJECTED';
    case FailedAuth = 'FAILED_AUTH';
    case FailedValidation = 'FAILED_VALIDATION';
    case RetryWait = 'RETRY_WAIT';
    case Conflict = 'CONFLICT';
    case NeedsManualReview = 'NEEDS_MANUAL_REVIEW';
    case Cancelled = 'CANCELLED';

    public function label(): string
    {
        return match ($this) {
            self::LocalDraft => 'Draf lokal',
            self::Validated => 'Tervalidasi',
            self::PendingApproval => 'Menunggu persetujuan',
            self::Approved => 'Disetujui',
            self::Queued => 'Dalam antrean',
            self::Sent => 'Terkirim',
            self::Accepted => 'Diterima provider',
            self::Synced => 'Tersinkron',
            self::Rejected => 'Ditolak',
            self::FailedAuth => 'Gagal autentikasi',
            self::FailedValidation => 'Gagal validasi',
            self::RetryWait => 'Menunggu percobaan ulang',
            self::Conflict => 'Konflik',
            self::NeedsManualReview => 'Perlu tinjauan manual',
            self::Cancelled => 'Dibatalkan',
        };
    }

    /** Status akhir: tidak akan diproses worker lagi tanpa aksi manusia. */
    public function isTerminal(): bool
    {
        return in_array($this, [self::Synced, self::Rejected, self::FailedValidation, self::Conflict, self::NeedsManualReview, self::Cancelled, self::FailedAuth], true);
    }

    /** Status yang boleh diulang lewat tombol "Coba lagi". */
    public function isRetryable(): bool
    {
        return in_array($this, [self::Rejected, self::FailedAuth, self::NeedsManualReview, self::RetryWait, self::Conflict], true);
    }

    public function isFailure(): bool
    {
        return in_array($this, [self::Rejected, self::FailedAuth, self::FailedValidation, self::Conflict, self::NeedsManualReview], true);
    }

    /** @return array<int, array{value: string, label: string}> */
    public static function options(): array
    {
        return array_map(fn (self $case) => ['value' => $case->value, 'label' => $case->label()], self::cases());
    }
}
