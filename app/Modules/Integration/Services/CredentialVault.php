<?php

namespace Modules\Integration\Services;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Modules\AuditLog\Enums\AuditAction;
use Modules\AuditLog\Services\AuditLogService;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\CredentialStatus;
use Modules\Integration\Enums\CredentialType;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Models\IntegrationCredential;
use Modules\Integration\Models\IntegrationProvider;

/**
 * Penyimpanan kredensial provider nasional.
 *
 * - Rahasia dienkripsi (cast encrypted:array, APP_KEY) dan TIDAK pernah
 *   dikembalikan lewat API — hanya `masked()`.
 * - Satu kredensial aktif per provider + environment; menyimpan yang baru
 *   otomatis merotasi yang lama (rahasia lama dihapus, metadata disimpan).
 * - Pencabutan menghapus rahasia & token seketika.
 * - Token API internal One Atma (Sanctum) ditolak: kredensial internal
 *   tidak boleh dipakai sebagai kredensial PDDikti/SISTER.
 */
class CredentialVault
{
    private const MAX_SECRET_LENGTH = 2000;

    /** Kolom identitas yang boleh tampil sebagian (bukan rahasia). */
    private const IDENTITY_FIELDS = ['username'];

    public function __construct(
        private readonly IntegrationAuditor $auditor,
        private readonly AuditLogService $auditLog,
    ) {}

    /**
     * @param  array<string, mixed>  $secrets
     *
     * @throws ValidationException
     */
    public function store(
        IntegrationProvider $provider,
        IntegrationEnvironment $environment,
        CredentialType $type,
        array $secrets,
        User $actor,
        ?string $label = null,
        ?Carbon $expiresAt = null,
    ): IntegrationCredential {
        $catalog = ProviderCatalog::get($provider->code);
        $secrets = $this->validateSecrets($catalog, $environment, $type, $secrets);

        $credential = DB::transaction(function () use ($provider, $environment, $type, $secrets, $actor, $label, $expiresAt): IntegrationCredential {
            $previous = $this->active($provider, $environment, lock: true);

            if ($previous !== null) {
                $previous->forceFill([
                    'status' => CredentialStatus::Rotated,
                    'secret_payload' => null,
                    'access_token' => null,
                    'token_expires_at' => null,
                ])->save();
            }

            return IntegrationCredential::create([
                'integration_provider_id' => $provider->id,
                'environment' => $environment,
                'credential_type' => $type,
                'label' => $label,
                'secret_payload' => $secrets,
                'masked_hint' => $this->maskHints($secrets),
                'version' => (int) (IntegrationCredential::query()->where('integration_provider_id', $provider->id)->where('environment', $environment->value)->max('version') ?? 0) + 1,
                'status' => CredentialStatus::Active,
                'expires_at' => $expiresAt,
                'created_by' => $actor->id,
                'rotated_from_id' => $previous?->id,
            ]);
        });

        $event = $credential->rotated_from_id ? 'credential.rotated' : 'credential.stored';
        $context = ['environment' => $environment->value, 'type' => $type->value, 'version' => $credential->version, 'fields' => array_keys($secrets)];
        $this->auditor->record($event, $provider->code, $credential, $context, actor: $actor);
        $this->auditLog->recordAction($credential, AuditAction::Created, ['event' => $event, ...$context]);

        return $credential;
    }

    public function revoke(IntegrationCredential $credential, User $actor, string $reason): IntegrationCredential
    {
        if ($credential->status === CredentialStatus::Revoked) {
            return $credential;
        }

        $credential->forceFill([
            'status' => CredentialStatus::Revoked,
            'secret_payload' => null,
            'access_token' => null,
            'token_expires_at' => null,
            'revoked_at' => Carbon::now(),
            'revoked_by' => $actor->id,
            'revoke_reason' => mb_substr($reason, 0, 500),
        ])->save();

        $provider = $credential->provider;
        $this->auditor->record('credential.revoked', $provider?->code, $credential, ['environment' => $credential->environment->value, 'version' => $credential->version, 'reason' => $reason], actor: $actor);
        $this->auditLog->recordAction($credential, AuditAction::Updated, ['event' => 'credential.revoked', 'version' => $credential->version], $reason);

        return $credential;
    }

    public function active(IntegrationProvider $provider, IntegrationEnvironment $environment, bool $lock = false): ?IntegrationCredential
    {
        $query = IntegrationCredential::query()
            ->where('integration_provider_id', $provider->id)
            ->where('environment', $environment->value)
            ->where('status', CredentialStatus::Active->value)
            ->latest('version');

        if ($lock) {
            $query->lockForUpdate();
        }

        $credential = $query->first();

        if ($credential !== null && $credential->expires_at !== null && $credential->expires_at->isPast()) {
            return null;
        }

        return $credential;
    }

    /** @return array<string, mixed> tampilan aman (tanpa rahasia) */
    public function masked(IntegrationCredential $credential): array
    {
        return [
            'id' => $credential->id,
            'environment' => $credential->environment->value,
            'credential_type' => $credential->credential_type->value,
            'credential_type_label' => $credential->credential_type->label(),
            'label' => $credential->label,
            'version' => $credential->version,
            'status' => $credential->status->value,
            'status_label' => $credential->status->label(),
            'fields' => $credential->masked_hint ?? [],
            'has_token' => $credential->access_token !== null && $credential->token_expires_at?->isFuture() === true,
            'token_expires_at' => $credential->token_expires_at?->toIso8601String(),
            'expires_at' => $credential->expires_at?->toIso8601String(),
            'is_expired' => $credential->expires_at?->isPast() ?? false,
            'last_used_at' => $credential->last_used_at?->toIso8601String(),
            'created_at' => $credential->created_at?->toIso8601String(),
            'created_by' => $credential->created_by,
            'revoked_at' => $credential->revoked_at?->toIso8601String(),
            'revoke_reason' => $credential->revoke_reason,
        ];
    }

    /**
     * @param  array<string, mixed>  $catalog
     * @param  array<string, mixed>  $secrets
     * @return array<string, string>
     */
    private function validateSecrets(array $catalog, IntegrationEnvironment $environment, CredentialType $type, array $secrets): array
    {
        $allowedTypes = array_map(fn (CredentialType $t) => $t->value, $catalog['credential_types'] ?? []);

        if ($allowedTypes === [] || ! in_array($type->value, $allowedTypes, true)) {
            throw ValidationException::withMessages(['credential_type' => 'Jenis kredensial ini tidak didukung provider '.$catalog['name'].'.']);
        }

        if (($catalog['sandbox_only'] ?? false) && $environment === IntegrationEnvironment::Production) {
            throw ValidationException::withMessages(['environment' => 'Provider ini hanya memiliki environment sandbox.']);
        }

        $fields = $catalog['credential_fields'] ?? [];
        $unknown = array_diff(array_keys($secrets), $fields);

        if ($unknown !== []) {
            throw ValidationException::withMessages(['secrets' => 'Kolom kredensial tidak dikenal: '.implode(', ', $unknown).'.']);
        }

        $clean = [];
        $errors = [];

        foreach ($fields as $field) {
            $value = $secrets[$field] ?? null;

            if (! is_string($value) || trim($value) === '') {
                $errors["secrets.{$field}"] = "Kolom {$field} wajib diisi.";

                continue;
            }

            if (mb_strlen($value) > self::MAX_SECRET_LENGTH) {
                $errors["secrets.{$field}"] = "Kolom {$field} terlalu panjang.";

                continue;
            }

            if ($this->looksLikeInternalToken($value)) {
                $errors["secrets.{$field}"] = 'Nilai ini adalah token API internal One Atma. Kredensial internal tidak boleh dipakai untuk provider nasional — gunakan kredensial resmi dari lembaga terkait.';

                continue;
            }

            $clean[$field] = $field === 'username' ? trim($value) : $value;
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $clean;
    }

    /**
     * Token Sanctum One Atma: "<id ULID/angka>|<prefix opsional><40 karakter acak + crc32b>".
     * Ditolak berdasarkan format, dan juga bila hash-nya terdaftar di personal_access_tokens.
     */
    private function looksLikeInternalToken(string $value): bool
    {
        if (preg_match('/^([0-9A-Za-z]{1,40})\|(.+)$/', $value, $m) !== 1) {
            return false;
        }

        $prefix = (string) config('sanctum.token_prefix', '');
        $secret = $prefix !== '' && str_starts_with($m[2], $prefix) ? substr($m[2], strlen($prefix)) : $m[2];

        if (preg_match('/^[A-Za-z0-9]{40,}$/', $secret) === 1) {
            return true;
        }

        return DB::table('personal_access_tokens')->where('token', hash('sha256', $m[2]))->exists();
    }

    /**
     * @param  array<string, string>  $secrets
     * @return array<string, array{set: bool, hint: string}>
     */
    private function maskHints(array $secrets): array
    {
        $hints = [];

        foreach ($secrets as $field => $value) {
            $hints[$field] = ['set' => true, 'hint' => in_array($field, self::IDENTITY_FIELDS, true)
                ? mb_substr($value, 0, 2).str_repeat('*', 4)
                : (mb_strlen($value) >= 12 ? '••••'.mb_substr($value, -2) : '••••')];
        }

        return $hints;
    }
}
