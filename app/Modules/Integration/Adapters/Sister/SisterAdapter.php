<?php

namespace Modules\Integration\Adapters\Sister;

use Modules\Integration\Contracts\HealthResult;
use Modules\Integration\Contracts\OperationRequest;
use Modules\Integration\Contracts\OperationResult;
use Modules\Integration\Contracts\ProviderAdapter;
use Modules\Integration\Contracts\ProviderContext;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Services\HttpTransport;
use Modules\Integration\Services\TokenManager;

/**
 * Adapter API SISTER (Versi Cloud) — hanya baca/penautan.
 *
 * Kontrak (panduan "Informasi API SISTER (Versi Cloud)"):
 * - Sandbox  …/ws-sandbox.php/1.0, production …/ws.php/1.0.
 * - POST /authorize {username, password, id_pengguna} — kredensial dari menu
 *   "Kredensial API" peran SISTER WS-Basic. Token berlaku 60 menit.
 * - Header Authorization: Bearer <token>.
 * - GET /referensi/sdm (parameter id_sp, nama, nidn, nip) → id_sdm.
 * Nama kolom token pada respons /authorize tidak tertulis di teks panduan
 * (contoh berupa gambar) → dikonfigurasi `settings.auth_token_path`
 * (default "token") dan WAJIB diverifikasi di sandbox. Operasi tulis
 * belum terdokumentasi → tidak didukung.
 */
class SisterAdapter implements ProviderAdapter
{
    public function __construct(
        private readonly HttpTransport $http,
        private readonly TokenManager $tokens,
    ) {}

    public function code(): string
    {
        return 'sister';
    }

    public function testConnection(ProviderContext $context): HealthResult
    {
        $started = hrtime(true);
        $this->tokens->invalidate($context);
        $this->tokens->token($context, fn () => $this->authorize($context));
        $nidn = $context->provider->setting('health_check_nidn');

        if (is_string($nidn) && $nidn !== '') {
            $rows = $this->rows($this->get($context, 'referensi/sdm', ['nidn' => $nidn]), 'referensi/sdm');
            $message = 'Terhubung ke SISTER: /authorize berhasil dan /referensi/sdm merespons ('.count($rows).' baris).';
        } else {
            $message = 'Autentikasi SISTER berhasil. Panggilan baca belum diuji — isi pengaturan health_check_nidn untuk uji /referensi/sdm.';
        }

        return new HealthResult(true, $message, latencyMs: (int) round((hrtime(true) - $started) / 1_000_000));
    }

    public function execute(ProviderContext $context, OperationRequest $request): OperationResult
    {
        $path = $this->assertPath($request->operation);

        if ($request->type->writes()) {
            throw IntegrationException::unsupported('Operasi tulis SISTER belum terdokumentasi resmi (RESEARCH_REQUIRED).');
        }

        $query = $request->payload;
        $idSp = $context->provider->setting('id_sp');

        if ($path === 'referensi/sdm' && is_string($idSp) && $idSp !== '' && ! isset($query['id_sp'])) {
            $query['id_sp'] = $idSp;
        }

        $rows = $this->rows($this->get($context, $path, $query), $path);

        if ($request->type === OperationType::Read) {
            return new OperationResult(true, null, ['path' => $path, 'rows' => count($rows), 'columns' => array_keys($rows[0] ?? [])], $rows);
        }

        $field = $request->externalIdField ?? 'id_sdm';

        if ($rows !== [] && ! array_key_exists($field, $rows[0])) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "Respons {$path} tidak memuat kolom {$field}.");
        }

        $ids = array_values(array_unique(array_filter(array_map(fn ($r) => isset($r[$field]) && is_scalar($r[$field]) ? (string) $r[$field] : null, $rows))));

        return match (count($ids)) {
            0 => throw new IntegrationException(IntegrationErrorCode::ProviderRejected, 'SDM tidak ditemukan di SISTER.'),
            1 => new OperationResult(true, $ids[0], ['path' => $path, 'rows' => count($rows)]),
            default => throw new IntegrationException(IntegrationErrorCode::Conflict, "Lebih dari satu {$field} cocok; tautkan manual."),
        };
    }

    public function describeOperation(ProviderContext $context, string $operation): ?array
    {
        return null;
    }

    public function fetchReference(ProviderContext $context, string $operation): array
    {
        throw IntegrationException::unsupported('Tarik data referensi SISTER belum didukung.');
    }

    /**
     * @param  array<string, mixed>  $query
     * @return array<string, mixed>
     */
    private function get(ProviderContext $context, string $path, array $query, bool $retried = false): array
    {
        $token = $this->tokens->token($context, fn () => $this->authorize($context));

        try {
            return $this->http->send($context, 'GET', $this->url($context, $path), ['query' => $query, 'token' => $token], $path, ['path' => $path, 'query_fields' => array_keys($query)]);
        } catch (IntegrationException $e) {
            if (! $retried && $e->errorCode === IntegrationErrorCode::AuthFailed && $e->httpStatus === 401) {
                $this->tokens->invalidate($context);

                return $this->get($context, $path, $query, true);
            }

            throw $e;
        }
    }

    private function authorize(ProviderContext $context): string
    {
        $username = $context->secret('username');
        $password = $context->secret('password');
        $userId = $context->secret('id_pengguna');

        if ($username === null || $password === null || $userId === null) {
            throw IntegrationException::notConfigured('Kredensial SISTER (username, password, id_pengguna) belum lengkap.');
        }

        $body = $this->http->send($context, 'POST', $this->url($context, 'authorize'), ['json' => ['username' => $username, 'password' => $password, 'id_pengguna' => $userId]], 'authorize', ['path' => 'authorize']);
        $path = (string) $context->provider->setting('auth_token_path', 'token');
        $token = data_get($body, $path);

        if (! is_string($token) || $token === '') {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "Respons /authorize tidak memuat token pada '{$path}'. Kunci respons: ".implode(', ', array_slice(array_keys($body), 0, 10)).'. Sesuaikan pengaturan auth_token_path setelah verifikasi sandbox.');
        }

        return $token;
    }

    /**
     * @param  array<string, mixed>  $body
     * @return array<int, array<string, mixed>>
     */
    private function rows(array $body, string $path): array
    {
        $rows = array_is_list($body) ? $body : ($body['data'] ?? null);

        if (! is_array($rows) || ! array_is_list($rows)) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "Respons {$path} bukan daftar data yang dikenali.");
        }

        return array_values(array_filter($rows, 'is_array'));
    }

    private function url(ProviderContext $context, string $path): string
    {
        return rtrim((string) $context->baseUrl, '/').'/'.ltrim($path, '/');
    }

    private function assertPath(string $operation): string
    {
        if (preg_match('#^[a-z_]+(/[a-z_]+)?$#', $operation) !== 1) {
            throw IntegrationException::unsupported("Endpoint SISTER '{$operation}' tidak valid.");
        }

        return $operation;
    }
}
