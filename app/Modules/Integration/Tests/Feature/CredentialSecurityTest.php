<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Modules\AuditLog\Models\AuditLog;
use Modules\Integration\Enums\CredentialStatus;
use Modules\Integration\Models\IntegrationAuditEvent;
use Modules\Integration\Models\IntegrationCredential;
use Modules\Integration\Models\IntegrationLog;
use Modules\Integration\Support\IntegrationPermission;
use Modules\Tenancy\Enums\MembershipType;

require_once __DIR__.'/../Support/integration_helpers.php';

/*
| Keamanan kredensial (docs/integrasi/04): terenkripsi, tersamar, rotasi,
| pencabutan, tidak pernah kembali lewat API/log/audit, dan tidak boleh
| memakai token API internal One Atma.
*/

beforeEach(fn () => Http::preventStrayRequests());

function intStoreNeoFeeder(array $world, string $password = INT_FAKE_PASSWORD): TestResponse
{
    return intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'WS_USERNAME_PASSWORD', 'label' => 'Akun WS uji',
        'secrets' => ['username' => 'operator.feeder', 'password' => $password],
    ]);
}

test('credentials are stored encrypted and only ever returned masked', function () {
    $world = intWorld();

    $response = intStoreNeoFeeder($world)->assertCreated();
    expect($response->getContent())->not->toContain(INT_FAKE_PASSWORD)->not->toContain('operator.feeder');
    expect($response->json('data.fields.username.hint'))->toBe('op****')
        ->and($response->json('data.fields.password.set'))->toBeTrue()
        ->and($response->json('data'))->not->toHaveKey('secret_payload');

    $raw = DB::table('integration_credentials')->value('secret_payload');
    expect($raw)->not->toContain(INT_FAKE_PASSWORD)->not->toContain('operator.feeder');

    $credential = portalAsTenant($world['university'], fn () => IntegrationCredential::query()->sole());
    expect($credential->secret_payload['password'])->toBe(INT_FAKE_PASSWORD)
        ->and($credential->toArray())->not->toHaveKey('secret_payload')->not->toHaveKey('access_token');

    foreach (['/api/v1/integration/providers/pddikti_neo_feeder', '/api/v1/integration/providers/pddikti_neo_feeder/credentials', '/api/v1/integration/audit', '/api/v1/integration/overview'] as $url) {
        expect(intAs($world, $world['admin'])->getJson($url)->assertOk()->getContent())->not->toContain(INT_FAKE_PASSWORD);
    }

    expect(DB::table('integration_audit_events')->pluck('context')->implode(' '))->not->toContain(INT_FAKE_PASSWORD)
        ->and(AuditLog::query()->get()->toJson())->not->toContain(INT_FAKE_PASSWORD);
});

test('storing a new credential rotates the previous one and wipes its secret', function () {
    $world = intWorld();
    intStoreNeoFeeder($world)->assertCreated()->assertJsonPath('data.version', 1);
    intStoreNeoFeeder($world, 'rotated-password-456')->assertCreated()->assertJsonPath('data.version', 2);

    $credentials = portalAsTenant($world['university'], fn () => IntegrationCredential::query()->orderBy('version')->get());
    expect($credentials[0]->status)->toBe(CredentialStatus::Rotated)->and($credentials[0]->secret_payload)->toBeNull()
        ->and($credentials[1]->status)->toBe(CredentialStatus::Active)->and($credentials[1]->rotated_from_id)->toBe($credentials[0]->id);

    expect(portalAsTenant($world['university'], fn () => IntegrationAuditEvent::query()->pluck('event')->all()))->toContain('credential.stored', 'credential.rotated');
});

test('revoking a credential deletes the secret and token and returns the provider to not-configured state', function () {
    $world = intWorld();
    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/pddikti_neo_feeder', ['sandbox_base_url' => 'http://10.10.1.5:3003/ws/live2.php'])->assertOk();
    $id = intStoreNeoFeeder($world)->json('data.id');
    expect(intProvider($world, 'pddikti_neo_feeder')->connection_status->value)->toBe('CONFIGURED');

    intAs($world, $world['admin'])->postJson("/api/v1/integration/credentials/{$id}/revoke", [])->assertStatus(422);
    intAs($world, $world['admin'])->postJson("/api/v1/integration/credentials/{$id}/revoke", ['reason' => 'Operator WS berganti'])
        ->assertOk()->assertJsonPath('data.status', 'revoked');

    $credential = portalAsTenant($world['university'], fn () => IntegrationCredential::query()->find($id));
    expect($credential->secret_payload)->toBeNull()->and($credential->access_token)->toBeNull()->and($credential->revoked_by)->toBe($world['admin']->id)
        ->and(intProvider($world, 'pddikti_neo_feeder')->connection_status->value)->toBe('ACCESS_PENDING');
});

test('One Atma internal API tokens and unknown or missing fields are rejected as provider credentials', function () {
    $world = intWorld();
    $internalToken = $world['admin']->createToken('internal')->plainTextToken;

    intStoreNeoFeeder($world, $internalToken)->assertStatus(422)->assertJsonValidationErrors(['secrets.password']);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'WS_USERNAME_PASSWORD', 'secrets' => ['username' => 'a', 'password' => 'b', 'api_key' => 'x'],
    ])->assertStatus(422)->assertJsonValidationErrors(['secrets']);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sister/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'WS_USERNAME_PASSWORD', 'secrets' => ['username' => 'a', 'password' => 'b'],
    ])->assertStatus(422)->assertJsonValidationErrors(['secrets.id_pengguna']);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'API_KEY', 'secrets' => ['api_key' => 'x'],
    ])->assertStatus(422)->assertJsonValidationErrors(['credential_type']);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/credentials', [
        'environment' => 'production', 'credential_type' => 'API_KEY', 'secrets' => ['api_key' => 'x'],
    ])->assertStatus(422)->assertJsonValidationErrors(['environment']);

    expect(portalAsTenant($world['university'], fn () => IntegrationCredential::query()->count()))->toBe(0);
});

test('only Integration Admin permissions can read or manage credentials', function () {
    $world = intWorld();
    intStoreNeoFeeder($world)->assertCreated();

    $configurator = User::factory()->create();
    portalGrant($world, $configurator, [IntegrationPermission::PROVIDERS_READ, IntegrationPermission::PROVIDERS_UPDATE], MembershipType::Staff);

    intAs($world, $configurator)->getJson('/api/v1/integration/providers/pddikti_neo_feeder/credentials')->assertForbidden();
    intAs($world, $configurator)->postJson('/api/v1/integration/providers/pddikti_neo_feeder/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'WS_USERNAME_PASSWORD', 'secrets' => ['username' => 'x', 'password' => 'y'],
    ])->assertForbidden();
    $detail = intAs($world, $configurator)->getJson('/api/v1/integration/providers/pddikti_neo_feeder')->assertOk();
    expect($detail->json('data'))->not->toHaveKey('credentials')
        ->and($detail->json('data.active_credentials.sandbox'))->toBeTrue();
});

test('provider calls never write tokens or passwords to integration logs', function () {
    $world = intWorld();
    Http::fake(['10.10.1.5:3003/*' => Http::sequence()
        ->push(['error_code' => 0, 'error_desc' => '', 'data' => ['token' => 'eyJhbGciOiJIUzI1NiJ9.SECRETTOKENBODY.sig']])
        ->push(['error_code' => 0, 'error_desc' => '', 'data' => [['id_perguruan_tinggi' => 'pt-uuid', 'nama_perguruan_tinggi' => 'Uji']]])]);

    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/pddikti_neo_feeder', ['sandbox_base_url' => 'http://10.10.1.5:3003/ws/live2.php'])->assertOk();
    intStoreNeoFeeder($world)->assertCreated();
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')->assertOk()->assertJsonPath('data.ok', true);

    $logs = portalAsTenant($world['university'], fn () => IntegrationLog::query()->get());
    expect($logs)->toHaveCount(2)
        ->and($logs->toJson())->not->toContain(INT_FAKE_PASSWORD)->not->toContain('SECRETTOKENBODY')->not->toContain('operator.feeder');

    $credential = portalAsTenant($world['university'], fn () => IntegrationCredential::query()->sole());
    expect(DB::table('integration_credentials')->value('access_token'))->not->toContain('SECRETTOKENBODY')
        ->and($credential->access_token)->toContain('SECRETTOKENBODY');
});
