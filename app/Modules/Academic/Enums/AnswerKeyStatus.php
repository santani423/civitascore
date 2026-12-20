<?php

namespace Modules\Academic\Enums;

/**
 * Status kunci jawaban soal bank. `verified` adalah bawaan setiap soal yang
 * dibuat lewat halaman Bank Soal (dosen sendiri yang memilih kuncinya).
 * `pending_verification` menandai kunci yang baru berupa KANDIDAT — mis. soal
 * impor dari dokumen yang tidak memuat kunci resmi. Soal seperti itu tetap
 * bisa dilihat dan diubah, tetapi tidak dapat diterapkan ke ujian (yang
 * dinilai otomatis dari kunci ini) sampai dosen memverifikasinya — lihat
 * QuestionBankService::applyToExam().
 */
enum AnswerKeyStatus: string
{
    case Verified = 'verified';
    case PendingVerification = 'pending_verification';

    public function label(): string
    {
        return match ($this) {
            self::Verified => 'Terverifikasi',
            self::PendingVerification => 'Perlu verifikasi',
        };
    }
}
