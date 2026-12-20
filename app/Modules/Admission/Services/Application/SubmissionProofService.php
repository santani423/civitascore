<?php

namespace Modules\Admission\Services\Application;

use Illuminate\Support\Str;
use Modules\Admission\Enums\FormStatus;
use Modules\Admission\Exceptions\DomainRuleException;
use Modules\Admission\Models\Application;
use Modules\Admission\Support\PdfRenderer;
use Modules\Admission\Support\QrCode;
use Modules\FileManagement\Models\FileUpload;

/**
 * Bukti pendaftaran PDF + QR setelah formulir dikirim (audit 18 Des 2026,
 * temuan #13). Setiap pembangkitan menyimpan berkas baru — versi lama tetap
 * ada sebagai histori; unduhan memakai versi terbaru.
 *
 * Kode verifikasi = `{id aplikasi}-{HMAC}` (APP_KEY), sehingga tidak dapat
 * ditebak dan tidak butuh kolom baru. Verifikasi publik hanya menampilkan
 * nama tersamar dan status.
 */
class SubmissionProofService
{
    public const PATH_SEGMENT = 'submission-proof';

    public function __construct(private readonly PdfRenderer $pdf) {}

    public function latest(Application $application): ?FileUpload
    {
        return FileUpload::query()
            ->where('fileable_type', $application->getMorphClass())
            ->where('fileable_id', $application->getKey())
            ->where('path', 'like', '%/'.self::PATH_SEGMENT.'/%')
            ->latest('created_at')->latest('id')
            ->first();
    }

    public function latestOrGenerate(Application $application): FileUpload
    {
        return $this->latest($application) ?? $this->generate($application);
    }

    public function generate(Application $application): FileUpload
    {
        if ($application->registration_number === null || in_array($application->form_status, [FormStatus::Draft, FormStatus::Void], true)) {
            throw new DomainRuleException('Bukti pendaftaran tersedia setelah formulir dikirim.', 'NOT_SUBMITTED', 409);
        }

        $application->loadMissing(['account.profile', 'university', 'period', 'wave', 'admissionPath', 'choices.studyProgram', 'choices.studySystem']);
        $verificationUrl = $this->verificationUrl($application);

        $file = $this->pdf->render('admission::pdf.submission-proof', [
            'application' => $application,
            'choices' => $application->choices->sortBy('priority')->values(),
            'status' => $this->statusLabel($application),
            'qr' => QrCode::pngDataUri($verificationUrl),
            'verificationUrl' => $verificationUrl,
        ], 'bukti-pendaftaran-'.$application->registration_number.'.pdf', [
            (string) ($application->config_snapshot['period_code'] ?? 'pmb'), (string) $application->getKey(), self::PATH_SEGMENT,
        ]);

        $file->forceFill(['fileable_type' => $application->getMorphClass(), 'fileable_id' => $application->getKey(), 'university_id' => $application->university_id])->save();

        return $file;
    }

    public function code(Application $application): string
    {
        return $application->getKey().'-'.$this->signature((string) $application->getKey());
    }

    public function verificationUrl(Application $application): string
    {
        return rtrim((string) config('pmb.frontend_url'), '/').'/pmb/verifikasi-pendaftaran/'.$this->code($application);
    }

    /**
     * Verifikasi publik bukti pendaftaran (dipindai dari QR).
     *
     * @return array<string, mixed>|null
     */
    public function verify(string $code): ?array
    {
        if (! preg_match('/^([0-9a-z]{26})-([0-9a-f]{24})$/i', $code, $m) || ! hash_equals($this->signature(strtolower($m[1])), strtolower($m[2]))) {
            return null;
        }

        $application = Application::query()->withoutGlobalScopes()
            ->with(['account' => fn ($q) => $q->withoutGlobalScopes(), 'period' => fn ($q) => $q->withoutGlobalScopes(), 'admissionPath' => fn ($q) => $q->withoutGlobalScopes()])
            ->find(strtolower($m[1]));

        if ($application === null || $application->registration_number === null) {
            return null;
        }

        $name = (string) ($application->account?->name ?? '');

        return [
            'valid' => ! in_array($application->form_status, [FormStatus::Withdrawn, FormStatus::Void], true),
            'registration_number' => $application->registration_number,
            'name_masked' => implode(' ', array_map(fn ($part) => mb_substr($part, 0, 1).str_repeat('*', max(1, mb_strlen($part) - 1)), array_filter(explode(' ', $name)))),
            'period' => $application->period?->name,
            'path' => $application->admissionPath?->name,
            'submitted_at' => ($application->first_submitted_at ?? $application->submitted_at)?->toIso8601String(),
            'status' => $this->statusLabel($application),
        ];
    }

    public function statusLabel(Application $application): string
    {
        return match ($application->form_status) {
            FormStatus::Submitted => 'Formulir terkirim — menunggu verifikasi',
            FormStatus::RevisionRequested => 'Perlu perbaikan data/dokumen',
            FormStatus::Locked => 'Terverifikasi — tahap seleksi',
            FormStatus::Withdrawn => 'Ditarik oleh pendaftar',
            FormStatus::Void => 'Tidak berlaku',
            default => Str::headline($application->form_status->value),
        };
    }

    private function signature(string $applicationId): string
    {
        return substr(hash_hmac('sha256', 'pmb-submission-proof|'.$applicationId, (string) config('app.key')), 0, 24);
    }
}
