<?php

namespace Modules\Integration\Contracts;

use Modules\Integration\Exceptions\IntegrationException;

/**
 * Kontrak adapter provider (Anti-Corruption Layer). Adapter:
 * - hanya memanggil fungsi/endpoint yang tercantum di ProviderCatalog;
 * - melempar IntegrationException ternormalisasi untuk setiap kegagalan
 *   (tidak pernah mengembalikan sukses palsu);
 * - tidak pernah menulis rahasia ke log (HttpTransport menyanitasi).
 */
interface ProviderAdapter
{
    public function code(): string;

    /** Autentikasi + satu panggilan baca ringan. */
    public function testConnection(ProviderContext $context): HealthResult;

    /** @throws IntegrationException */
    public function execute(ProviderContext $context, OperationRequest $request): OperationResult;

    /**
     * Daftar kolom yang dikenal provider untuk sebuah operasi (mis. Neo
     * Feeder GetDictionary). Null bila provider tidak menyediakan kamus.
     *
     * @return array<int, string>|null
     *
     * @throws IntegrationException
     */
    public function describeOperation(ProviderContext $context, string $operation): ?array;

    /**
     * Tarik daftar nilai referensi (mis. GetAgama).
     *
     * @return array<int, array<string, mixed>>
     *
     * @throws IntegrationException
     */
    public function fetchReference(ProviderContext $context, string $operation): array;
}
