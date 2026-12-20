<?php

namespace Modules\Integration\Services;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Modules\Integration\Models\IntegrationAuditEvent;
use Modules\Integration\Support\LogSanitizer;

/**
 * Jejak audit khusus integrasi (siapa mengubah konfigurasi/kredensial,
 * menyetujui batch, menjalankan retry/rekonsiliasi). Konteks selalu
 * disanitasi: rahasia → [REDACTED], PII → disamarkan.
 */
class IntegrationAuditor
{
    public function __construct(private readonly Request $request) {}

    /** @param  array<string, mixed>  $context */
    public function record(string $event, ?string $providerCode, ?Model $subject = null, array $context = [], ?string $correlationId = null, ?User $actor = null): IntegrationAuditEvent
    {
        $actor ??= Auth::user() instanceof User ? Auth::user() : null;

        return IntegrationAuditEvent::create([
            'provider_code' => $providerCode,
            'event' => $event,
            'subject_type' => $subject ? class_basename($subject) : null,
            'subject_id' => $subject?->getKey(),
            'actor_id' => $actor?->getKey(),
            'context' => $context === [] ? null : LogSanitizer::sanitize($context),
            'correlation_id' => $correlationId,
            'ip_address' => $this->request->ip(),
            'user_agent' => mb_substr((string) $this->request->userAgent(), 0, 255) ?: null,
        ]);
    }
}
