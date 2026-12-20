<?php

namespace Modules\Integration\Adapters\NeoFeeder;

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
 * Adapter Web Service Neo Feeder PDDikti.
 *
 * Kontrak (Buku Petunjuk WS Feeder v2.2 & materi LLDIKTI VI 2026):
 * - POST JSON ke endpoint WS (mis. http://<server-neo-feeder>:3003/ws/live2.php);
 *   fungsi dipilih lewat "act".
 * - GetToken {username, password} → data.token; token dikirim di body.
 * - Sukses ⇔ error_code = 0. Selain itu galat, error_desc = pesan.
 * - Get*: filter (WHERE-like), order, limit, offset. Insert*: record.
 *   Update*: key + record. ID berupa UUID.
 * - Bila token ditolak: GetToken ulang lalu ulangi sekali.
 *
 * Belum diuji ke Neo Feeder nyata (BLOCKED: ACCESS REQUIRED) — diuji kontrak
 * dengan Http::fake sesuai contoh respons di panduan.
 */
class NeoFeederAdapter implements ProviderAdapter
{
    private const REFERENCE_PAGE = 1000;

    private const REFERENCE_MAX_PAGES = 100;

    public function __construct(
        private readonly HttpTransport $http,
        private readonly TokenManager $tokens,
    ) {}

    public function code(): string
    {
        return 'pddikti_neo_feeder';
    }

    public function testConnection(ProviderContext $context): HealthResult
    {
        $started = hrtime(true);
        $rows = $this->call($context, 'GetProfilPT', ['filter' => '', 'order' => '', 'limit' => 1, 'offset' => 0]);

        if (! is_array($rows)) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, 'GetProfilPT tidak mengembalikan data berbentuk daftar.');
        }

        return new HealthResult(true, 'Terhubung ke Neo Feeder: GetToken berhasil dan GetProfilPT merespons ('.count($rows).' baris).', latencyMs: (int) round((hrtime(true) - $started) / 1_000_000));
    }

    public function execute(ProviderContext $context, OperationRequest $request): OperationResult
    {
        $act = $this->assertAct($request->operation);

        return match ($request->type) {
            OperationType::Insert => $this->insert($context, $act, $request),
            OperationType::Update => $this->update($context, $act, $request),
            OperationType::Read => $this->read($context, $act, $request),
            OperationType::Link => $this->link($context, $act, $request),
        };
    }

    public function describeOperation(ProviderContext $context, string $operation): ?array
    {
        $data = $this->call($context, 'GetDictionary', ['fungsi' => $this->assertAct($operation)]);

        if (! is_array($data) || $data === []) {
            return null;
        }

        if (! array_is_list($data)) {
            return array_values(array_map('strval', array_keys($data)));
        }

        $names = [];

        foreach ($data as $row) {
            $name = is_array($row) ? ($row['column_name'] ?? $row['nama_kolom'] ?? $row['kolom'] ?? null) : null;

            if (is_string($name) && $name !== '') {
                $names[] = $name;
            }
        }

        return $names === [] ? null : $names;
    }

    public function fetchReference(ProviderContext $context, string $operation): array
    {
        $act = $this->assertAct($operation);
        $rows = [];

        for ($page = 0; $page < self::REFERENCE_MAX_PAGES; $page++) {
            $data = $this->call($context, $act, ['filter' => '', 'order' => '', 'limit' => self::REFERENCE_PAGE, 'offset' => $page * self::REFERENCE_PAGE]);

            if (! is_array($data) || ! array_is_list($data)) {
                throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "{$act} tidak mengembalikan daftar baris.");
            }

            foreach ($data as $row) {
                if (is_array($row)) {
                    $rows[] = $row;
                }
            }

            if (count($data) < self::REFERENCE_PAGE) {
                break;
            }
        }

        return $rows;
    }

    private function insert(ProviderContext $context, string $act, OperationRequest $request): OperationResult
    {
        $data = $this->call($context, $act, ['record' => $request->payload], ['record_fields' => array_keys($request->payload)]);
        $data = is_array($data) ? $data : [];
        $externalId = $request->externalIdField !== null && isset($data[$request->externalIdField]) && is_scalar($data[$request->externalIdField])
            ? (string) $data[$request->externalIdField]
            : $this->composite($request->keyFields, $request->payload);

        return new OperationResult(true, $externalId, ['act' => $act, 'returned_keys' => array_keys($data)]);
    }

    private function update(ProviderContext $context, string $act, OperationRequest $request): OperationResult
    {
        if ($request->key === []) {
            throw new IntegrationException(IntegrationErrorCode::Validation, 'Operasi update memerlukan key.');
        }

        $data = $this->call($context, $act, ['key' => $request->key, 'record' => $request->payload], ['key_fields' => array_keys($request->key), 'record_fields' => array_keys($request->payload)]);

        return new OperationResult(true, $this->composite($request->keyFields ?: array_keys($request->key), $request->key), ['act' => $act, 'returned_keys' => is_array($data) ? array_keys($data) : []]);
    }

    private function read(ProviderContext $context, string $act, OperationRequest $request): OperationResult
    {
        $rows = $this->rows($context, $act, $request->payload, 50);

        return new OperationResult(true, null, ['act' => $act, 'rows' => count($rows), 'columns' => array_keys($rows[0] ?? [])], $rows);
    }

    private function link(ProviderContext $context, string $act, OperationRequest $request): OperationResult
    {
        $field = $request->externalIdField ?? throw new IntegrationException(IntegrationErrorCode::Validation, 'Kolom ID eksternal untuk penautan belum ditentukan.');
        $rows = $this->rows($context, $act, $request->payload, 20);
        $ids = array_values(array_unique(array_filter(array_map(fn ($r) => isset($r[$field]) && is_scalar($r[$field]) ? (string) $r[$field] : null, $rows))));

        if ($rows !== [] && ! array_key_exists($field, $rows[0])) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "Respons {$act} tidak memuat kolom {$field}.");
        }

        return match (count($ids)) {
            0 => throw new IntegrationException(IntegrationErrorCode::ProviderRejected, "Data tidak ditemukan di Neo Feeder ({$act})."),
            1 => new OperationResult(true, $ids[0], ['act' => $act, 'rows' => count($rows)]),
            default => throw new IntegrationException(IntegrationErrorCode::Conflict, "Ditemukan lebih dari satu {$field} yang cocok; tautkan manual."),
        };
    }

    /**
     * @param  array<string, mixed>  $criteria
     * @return array<int, array<string, mixed>>
     */
    private function rows(ProviderContext $context, string $act, array $criteria, int $limit): array
    {
        $data = $this->call($context, $act, ['filter' => $this->filter($criteria), 'order' => '', 'limit' => $limit, 'offset' => 0], ['filter_fields' => array_keys($criteria)]);

        if (! is_array($data) || ! array_is_list($data)) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "{$act} tidak mengembalikan daftar baris.");
        }

        return array_values(array_filter($data, 'is_array'));
    }

    /**
     * Panggil fungsi WS dengan token; tangani envelope error_code.
     *
     * @param  array<string, mixed>  $params
     * @param  array<string, mixed>  $summary
     */
    private function call(ProviderContext $context, string $act, array $params, array $summary = [], bool $retried = false): mixed
    {
        $token = $this->tokens->token($context, fn () => $this->issueToken($context));
        $url = (string) $context->baseUrl;
        $summary = ['act' => $act, ...$summary];
        $body = $this->http->send($context, 'POST', $url, ['json' => ['act' => $act, 'token' => $token, ...$params]], $act, $summary);

        try {
            return $this->envelope($act, $body);
        } catch (IntegrationException $e) {
            if (! $retried && $e->errorCode === IntegrationErrorCode::TokenExpired) {
                $this->tokens->invalidate($context);

                return $this->call($context, $act, $params, $summary, true);
            }

            $this->http->logProviderError($context, $act, 'POST', $url, $e, $summary);

            throw $e;
        }
    }

    private function issueToken(ProviderContext $context): string
    {
        $username = $context->secret('username');
        $password = $context->secret('password');

        if ($username === null || $password === null) {
            throw IntegrationException::notConfigured('Username/password Web Service Neo Feeder belum diisi.');
        }

        $url = (string) $context->baseUrl;
        $body = $this->http->send($context, 'POST', $url, ['json' => ['act' => 'GetToken', 'username' => $username, 'password' => $password]], 'GetToken', ['act' => 'GetToken']);

        try {
            $data = $this->envelope('GetToken', $body);
        } catch (IntegrationException $e) {
            // Envelope tak dikenal = kontrak berubah (VERSION_MISMATCH), bukan salah kredensial.
            $error = $e->errorCode === IntegrationErrorCode::VersionMismatch
                ? $e
                : new IntegrationException(IntegrationErrorCode::AuthFailed, 'GetToken ditolak Neo Feeder: '.$e->getMessage());
            $this->http->logProviderError($context, 'GetToken', 'POST', $url, $error, ['act' => 'GetToken']);

            throw $error;
        }

        $token = is_array($data) ? ($data['token'] ?? null) : null;

        if (! is_string($token) || $token === '') {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, 'Respons GetToken tidak memuat data.token.');
        }

        return $token;
    }

    /** @param  array<string, mixed>  $body */
    private function envelope(string $act, array $body): mixed
    {
        if (! array_key_exists('error_code', $body)) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, "Respons {$act} tidak memiliki error_code — bukan format Web Service Neo Feeder yang dikenal.");
        }

        $code = (int) $body['error_code'];

        if ($code === 0) {
            return $body['data'] ?? [];
        }

        $desc = is_string($body['error_desc'] ?? null) ? trim($body['error_desc']) : '';
        $message = "Neo Feeder menolak {$act} (error_code {$code})".($desc !== '' ? ": {$desc}" : '.');

        if (str_contains(strtolower($desc), 'token')) {
            throw new IntegrationException(IntegrationErrorCode::TokenExpired, $message);
        }

        throw new IntegrationException(IntegrationErrorCode::ProviderRejected, $message);
    }

    /** @param  array<string, mixed>  $criteria */
    private function filter(array $criteria): string
    {
        $parts = [];

        foreach ($criteria as $column => $value) {
            if (preg_match('/^[a-z_][a-z0-9_]*$/i', (string) $column) !== 1 || ! is_scalar($value)) {
                throw new IntegrationException(IntegrationErrorCode::Validation, "Kriteria filter tidak valid: {$column}.");
            }

            $parts[] = $column." = '".str_replace("'", "''", (string) $value)."'";
        }

        return implode(' AND ', $parts);
    }

    /**
     * @param  array<int, string>  $fields
     * @param  array<string, mixed>  $values
     */
    private function composite(array $fields, array $values): ?string
    {
        if ($fields === []) {
            return null;
        }

        $parts = [];

        foreach ($fields as $field) {
            if (! isset($values[$field]) || ! is_scalar($values[$field]) || (string) $values[$field] === '') {
                return null;
            }

            $parts[] = (string) $values[$field];
        }

        return implode('|', $parts);
    }

    private function assertAct(string $operation): string
    {
        if (preg_match('/^[A-Z][A-Za-z0-9]+$/', $operation) !== 1) {
            throw IntegrationException::unsupported("Fungsi Neo Feeder '{$operation}' tidak valid.");
        }

        return $operation;
    }
}
