<?php

use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Modules\Academic\Models\Lecturer;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationSyncRecord;

require_once __DIR__.'/../Support/integration_helpers.php';

/*
| Test kontrak adapter SISTER sesuai panduan "Informasi API SISTER (Versi
| Cloud)": POST /authorize {username,password,id_pengguna} → Bearer token,
| GET /referensi/sdm?nidn= → id_sdm. Respons palsu (Http::fake); SISTER
| nyata: BLOCKED: ACCESS REQUIRED.
*/

const SISTER_SANDBOX = 'https://sister-api.kemdikbud.go.id/ws-sandbox.php/1.0';

beforeEach(fn () => Http::preventStrayRequests());

function sisterReady(array $world, array $settings = []): void
{
    $admin = fn () => intAs($world, $world['admin']);

    if ($settings !== []) {
        $admin()->putJson('/api/v1/integration/providers/sister', ['settings' => $settings])->assertOk();
    }

    $admin()->postJson('/api/v1/integration/providers/sister/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'WS_USERNAME_PASSWORD',
        'secrets' => ['username' => 'ws.sister.uji', 'password' => INT_FAKE_PASSWORD, 'id_pengguna' => 'pengguna-uuid-fiktif'],
    ])->assertCreated();
    $admin()->postJson('/api/v1/integration/providers/sister/enable')->assertOk();
}

function sisterLecturer(array $world, string $nidn): Lecturer
{
    [$lecturer] = array_values(portalLecturer($world));
    portalAsTenant($world['university'], fn () => $lecturer->forceFill(['nidn' => $nidn])->save());

    return $lecturer;
}

test('authorize sends the documented fields and a health check without a test NIDN is honest about what was verified', function () {
    $world = intWorld();
    Http::fake([SISTER_SANDBOX.'/authorize' => Http::response(['token' => 'sister-token-1'])]);
    sisterReady($world);

    $response = intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk()->assertJsonPath('data.ok', true);
    expect($response->json('data.message'))->toContain('belum diuji');

    Http::assertSent(fn (Request $r) => $r->url() === SISTER_SANDBOX.'/authorize' && $r->method() === 'POST'
        && $r->data() === ['username' => 'ws.sister.uji', 'password' => INT_FAKE_PASSWORD, 'id_pengguna' => 'pengguna-uuid-fiktif']);
});

test('the token field is configurable and a missing token is a version mismatch, not a success', function () {
    $world = intWorld();
    Http::fake([SISTER_SANDBOX.'/authorize' => Http::response(['data' => ['access_token' => 'nested-token']]), SISTER_SANDBOX.'/referensi/sdm*' => Http::response([['id_sdm' => 's-1']])]);
    sisterReady($world, ['health_check_nidn' => '0312345678']);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sister/test-connection')
        ->assertOk()->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', 'VERSION_MISMATCH');

    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/sister', ['settings' => ['auth_token_path' => 'data.access_token']])->assertOk();
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk()->assertJsonPath('data.ok', true);

    Http::assertSent(fn (Request $r) => str_starts_with($r->url(), SISTER_SANDBOX.'/referensi/sdm?nidn=0312345678') && $r->hasHeader('Authorization', 'Bearer nested-token'));
});

test('linking lecturers stores id_sdm, and ambiguous or missing matches need manual review', function () {
    $world = intWorld();
    $found = sisterLecturer($world, '0311111111');
    $twice = sisterLecturer($world, '0322222222');
    $missing = sisterLecturer($world, '0333333333');

    Http::fake(function (Request $request) {
        if (str_ends_with($request->url(), '/authorize')) {
            return Http::response(['token' => 'tok']);
        }

        return match ($request->data()['nidn'] ?? null) {
            '0311111111' => Http::response(['data' => [['id_sdm' => 'sdm-fiktif-1', 'nama_sdm' => 'Dosen A']]]),
            '0322222222' => Http::response([['id_sdm' => 'sdm-2a'], ['id_sdm' => 'sdm-2b']]),
            default => Http::response([]),
        };
    });
    sisterReady($world);
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk();
    $mapping = intMapping($world, 'sister', 'lecturer', 'referensi/sdm');
    intActivate($world, $mapping);

    $batchId = intCreateBatch($world, $mapping, submit: true)->assertCreated()->json('data.id');
    $records = portalAsTenant($world['university'], fn () => IntegrationSyncRecord::query()->where('integration_sync_batch_id', $batchId)->get()->keyBy('internal_id'));

    expect($records[$found->id]->status)->toBe(SyncStatus::Synced)->and($records[$found->id]->external_id)->toBe('sdm-fiktif-1')
        ->and($records[$twice->id]->status)->toBe(SyncStatus::Conflict)
        ->and($records[$missing->id]->status)->toBe(SyncStatus::Rejected);

    expect(portalAsTenant($world['university'], fn () => IntegrationExternalReference::query()->pluck('external_id')->all()))->toBe(['sdm-fiktif-1']);
});

test('an expired token (HTTP 401) triggers exactly one re-authorization', function () {
    $world = intWorld();
    $lecturer = sisterLecturer($world, '0311111111');
    $authorizations = 0;

    Http::fake(function (Request $request) use (&$authorizations) {
        if (str_ends_with($request->url(), '/authorize')) {
            $authorizations++;

            return Http::response(['token' => "tok-{$authorizations}"]);
        }

        return $request->hasHeader('Authorization', 'Bearer tok-1')
            ? Http::response(['message' => 'Token expired'], 401)
            : Http::response([['id_sdm' => 'sdm-1']]);
    });
    sisterReady($world);
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk();
    $mapping = intMapping($world, 'sister', 'lecturer', 'referensi/sdm');
    intActivate($world, $mapping);

    intCreateBatch($world, $mapping, submit: true)->assertCreated()->assertJsonPath('data.status', 'SYNCED');
    expect($authorizations)->toBe(2);
});
