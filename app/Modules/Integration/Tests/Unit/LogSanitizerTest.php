<?php

use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Services\CallLogger;
use Modules\Integration\Services\MappingService;
use Modules\Integration\Support\LogSanitizer;

test('secrets are redacted and personal data is masked recursively', function () {
    $clean = LogSanitizer::sanitize([
        'act' => 'GetToken',
        'password' => 'super-secret',
        'token' => 'abc',
        'Authorization' => 'Bearer xyz',
        'id_pengguna' => 'uuid',
        'record' => ['nik' => '3171234567890001', 'nama_ibu_kandung' => 'Maria Ibu', 'email' => 'mhs@kampus.ac.id', 'nim' => '2024001'],
    ]);

    expect($clean['act'])->toBe('GetToken')
        ->and($clean['password'])->toBe('[REDACTED]')->and($clean['token'])->toBe('[REDACTED]')
        ->and($clean['Authorization'])->toBe('[REDACTED]')->and($clean['id_pengguna'])->toBe('[REDACTED]')
        ->and($clean['record']['nik'])->not->toContain('31712345678')->toEndWith('01')
        ->and($clean['record']['nama_ibu_kandung'])->not->toContain('Maria')
        ->and($clean['record']['email'])->not->toContain('mhs@');
});

test('free text is scrubbed of bearer tokens, JWTs and inline passwords', function () {
    $text = LogSanitizer::scrubString('Gagal: Authorization: Bearer abc.def.ghi token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sigsig password=rahasia123');

    expect($text)->not->toContain('abc.def.ghi')->not->toContain('eyJhbGciOiJIUzI1NiJ9')->not->toContain('rahasia123');
});

test('logged endpoints keep parameter names but drop values and userinfo', function () {
    expect(CallLogger::safeEndpoint('https://user:pass@sister.example/ws.php/1.0/referensi/sdm?nidn=0312345678&id_sp=x'))
        ->toBe('https://sister.example/ws.php/1.0/referensi/sdm?nidn=…&id_sp=…');
});

test('payload hashes are order-independent and idempotency keys change with the payload', function () {
    $a = MappingService::hash(['payload' => ['b' => 1, 'a' => ['y' => 2, 'x' => 1]], 'key' => []]);
    $b = MappingService::hash(['key' => [], 'payload' => ['a' => ['x' => 1, 'y' => 2], 'b' => 1]]);
    $c = MappingService::hash(['payload' => ['a' => ['x' => 1, 'y' => 2], 'b' => 2], 'key' => []]);

    expect($a)->toBe($b)->not->toBe($c);
});

test('error codes map to retry policy and sync statuses consistently', function () {
    expect(IntegrationErrorCode::Timeout->retryable())->toBeTrue()
        ->and(IntegrationErrorCode::Timeout->syncStatus())->toBe(SyncStatus::RetryWait)
        ->and(IntegrationErrorCode::AuthFailed->retryable())->toBeFalse()
        ->and(IntegrationErrorCode::AuthFailed->syncStatus())->toBe(SyncStatus::FailedAuth)
        ->and(IntegrationErrorCode::VersionMismatch->syncStatus())->toBe(SyncStatus::FailedValidation)
        ->and(IntegrationErrorCode::ProviderRejected->syncStatus())->toBe(SyncStatus::Rejected)
        ->and(SyncStatus::Synced->isTerminal())->toBeTrue();
});
