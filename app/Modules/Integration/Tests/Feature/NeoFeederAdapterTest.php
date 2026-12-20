<?php

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Modules\Integration\Adapters\NeoFeeder\NeoFeederAdapter;
use Modules\Integration\Contracts\OperationRequest;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationReferenceValue;
use Modules\Integration\Models\IntegrationSyncRecord;
use Modules\Integration\Services\ProviderRegistry;

require_once __DIR__.'/../Support/integration_helpers.php';

/*
| Test KONTRAK adapter Neo Feeder terhadap format yang tertulis di Buku
| Petunjuk WS v2.2 (act/token/error_code/data). Semua respons dipalsukan
| (Http::fake) — status: MOCK TESTED; Neo Feeder nyata: BLOCKED: ACCESS REQUIRED.
| Kode referensi di test ini fiktif, bukan kode nasional.
*/

const NF_URL = 'http://10.10.1.5:3003/ws/live2.php';

beforeEach(fn () => Http::preventStrayRequests());

/** @param  array<string, callable|array>  $acts */
function nfFake(array $acts, array &$calls = []): void
{
    Http::fake(function (Request $request) use ($acts, &$calls) {
        $body = $request->data();
        $calls[] = ['act' => $body['act'] ?? null, 'body' => $body, 'headers' => $request->headers(), 'url' => $request->url()];
        $handler = $acts[$body['act'] ?? ''] ?? null;

        if (is_callable($handler)) {
            return $handler($body, $calls);
        }

        return Http::response($handler ?? ['error_code' => 999, 'error_desc' => 'act tidak dikenal fake'], 200);
    });
}

function nfOk(mixed $data): array
{
    return ['error_code' => 0, 'error_desc' => '', 'data' => $data];
}

function nfReady(array $world, string $url = NF_URL): void
{
    $admin = fn () => intAs($world, $world['admin']);
    $admin()->putJson('/api/v1/integration/providers/pddikti_neo_feeder', ['sandbox_base_url' => $url, 'settings' => ['id_perguruan_tinggi' => 'pt-uuid-fiktif']])->assertOk();
    $admin()->postJson('/api/v1/integration/providers/pddikti_neo_feeder/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'WS_USERNAME_PASSWORD', 'secrets' => ['username' => 'ws.uji', 'password' => INT_FAKE_PASSWORD],
    ])->assertCreated();
    $admin()->postJson('/api/v1/integration/providers/pddikti_neo_feeder/enable')->assertOk();
}

test('connection test uses GetToken then GetProfilPT and only then reports SANDBOX_CONNECTED', function () {
    $world = intWorld();
    $calls = [];
    nfFake(['GetToken' => nfOk(['token' => 'tok-1']), 'GetProfilPT' => nfOk([['id_perguruan_tinggi' => 'pt-1']])], $calls);
    nfReady($world);
    expect(intProvider($world, 'pddikti_neo_feeder')->connection_status->value)->toBe('CONFIGURED');

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')
        ->assertOk()->assertJsonPath('data.ok', true)->assertJsonPath('data.provider.connection_status', 'SANDBOX_CONNECTED');

    expect(array_column($calls, 'act'))->toBe(['GetToken', 'GetProfilPT'])
        ->and($calls[0]['body'])->toBe(['act' => 'GetToken', 'username' => 'ws.uji', 'password' => INT_FAKE_PASSWORD])
        ->and($calls[1]['body']['token'])->toBe('tok-1')->and($calls[1]['body']['limit'])->toBe(1)
        ->and($calls[1]['headers']['X-Correlation-ID'][0])->toStartWith('INT-')
        ->and($calls[1]['headers']['User-Agent'][0])->toBe('OneAtma-Integration/1.0');
});

test('connection failures map to the right status and never claim connected', function (string $scenario, string $status, string $code) {
    $world = intWorld();
    $getToken = match ($scenario) {
        'wrong_password' => ['error_code' => 104, 'error_desc' => 'Username atau password salah', 'data' => []],
        'timeout' => fn () => throw new ConnectionException('cURL error 28: Operation timed out after 20001 milliseconds'),
        'server_error' => fn () => Http::response('Bad gateway', 503),
        'not_json' => fn () => Http::response('<html>login</html>', 200),
        'unknown_envelope' => ['status' => 'ok', 'token' => 'x'],
    };
    nfFake(['GetToken' => $getToken, 'GetProfilPT' => nfOk([])]);
    nfReady($world);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')
        ->assertOk()->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', $code)
        ->assertJsonPath('data.provider.connection_status', $status);
})->with([
    'wrong password' => ['wrong_password', 'AUTH_FAILED', 'AUTH_FAILED'],
    'timeout' => ['timeout', 'NETWORK_ERROR', 'TIMEOUT'],
    'server error' => ['server_error', 'NETWORK_ERROR', 'PROVIDER_UNAVAILABLE'],
    'not json' => ['not_json', 'HEALTH_UNKNOWN', 'VERSION_MISMATCH'],
    'unknown envelope' => ['unknown_envelope', 'HEALTH_UNKNOWN', 'VERSION_MISMATCH'],
]);

test('plain HTTP is refused for public hosts — only campus-internal Neo Feeder hosts may use http', function () {
    $world = intWorld();
    nfReady($world, 'http://feeder.example.ac.id:3003/ws/live2.php');

    $response = intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')->assertOk()->assertJsonPath('data.ok', false);
    expect($response->json('data.message'))->toContain('HTTPS')
        ->and($response->json('data.provider.connection_status'))->toBe('CONFIGURED');
    Http::assertNothingSent();
});

test('the token is reused within its lifetime and re-issued once when Neo Feeder rejects it', function () {
    $world = intWorld();
    $calls = [];
    $tokens = 0;
    nfFake([
        'GetToken' => function () use (&$tokens) {
            $tokens++;

            return Http::response(nfOk(['token' => "tok-{$tokens}"]));
        },
        'GetProfilPT' => nfOk([['id_perguruan_tinggi' => 'pt-1']]),
        'GetListMahasiswa' => fn (array $body) => Http::response($body['token'] === 'tok-1'
            ? ['error_code' => 100, 'error_desc' => 'Invalid token. Token expired', 'data' => []]
            : nfOk([['id_mahasiswa' => 'm-1', 'nim' => '123']])),
    ], $calls);
    nfReady($world);
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')->assertOk();

    $result = portalAsTenant($world['university'], function () {
        $registry = app(ProviderRegistry::class);
        $provider = $registry->provider('pddikti_neo_feeder');

        return app(NeoFeederAdapter::class)->execute($registry->context($provider), new OperationRequest('GetListMahasiswa', OperationType::Read, ['nim' => "12'3"]));
    });

    expect($result->summary['rows'])->toBe(1)->and($tokens)->toBe(2)
        ->and(array_column($calls, 'act'))->toBe(['GetToken', 'GetProfilPT', 'GetListMahasiswa', 'GetToken', 'GetListMahasiswa'])
        ->and($calls[2]['body']['filter'])->toBe("nim = '12''3'");
});

test('student biodata is inserted with mapped national codes and the returned id_mahasiswa becomes the external reference', function () {
    $world = intWorld();
    $calls = [];
    nfFake([
        'GetToken' => nfOk(['token' => 'tok-1']),
        'GetProfilPT' => nfOk([['id_perguruan_tinggi' => 'pt-1']]),
        'InsertBiodataMahasiswa' => nfOk(['id_mahasiswa' => 'uuid-mhs-fiktif-1']),
    ], $calls);
    nfReady($world);
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')->assertOk();

    portalAsTenant($world['university'], fn () => $world['student']->forceFill(['gender' => 'female', 'birth_place' => 'Jakarta', 'phone' => '0812-3456-7890'])->save());
    intProfile($world, $world['student']);
    $mapping = intMapping($world, 'pddikti_neo_feeder', 'student', 'InsertBiodataMahasiswa');

    // Sebelum value map diisi: preview menjelaskan kekurangan, data sensitif tersamar.
    $preview = intAs($world, $world['admin'])->postJson("/api/v1/integration/mappings/{$mapping->id}/preview")->assertOk()->json('data.rows.0');
    expect($preview['valid'])->toBeFalse()
        ->and(implode(' ', $preview['errors']['id_agama']))->toContain("'Katolik' belum dipetakan")
        ->and($preview['payload']['nik'])->toBe('[DISAMARKAN]')
        ->and($preview['payload']['nama_ibu_kandung'])->toBe('[DISAMARKAN]')
        ->and($preview['payload']['jenis_kelamin'])->toBe('*');

    foreach (['religion' => ['Katolik' => '91'], 'region' => ['316000' => '316099'], 'residence_type' => ['kos' => '93'], 'transportation' => ['motor' => '94']] as $set => $pairs) {
        intAs($world, $world['admin'])->putJson("/api/v1/integration/providers/pddikti_neo_feeder/code-sets/{$set}/value-maps", [
            'maps' => collect($pairs)->map(fn ($ext, $int) => ['internal_value' => (string) $int, 'external_value' => $ext])->values()->all(),
        ])->assertOk();
    }

    intActivate($world, $mapping);
    $batchId = intCreateBatch($world, $mapping, submit: true)->assertCreated()->assertJsonPath('data.valid_records', 1)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk()->assertJsonPath('data.status', 'SYNCED');

    $insert = collect($calls)->firstWhere('act', 'InsertBiodataMahasiswa')['body'];
    expect($insert['token'])->toBe('tok-1')
        ->and($insert['record'])->toMatchArray([
            'nama_mahasiswa' => $world['student']->name, 'jenis_kelamin' => 'P', 'tempat_lahir' => 'Jakarta',
            'id_agama' => '91', 'nik' => '3171234567890001', 'kewarganegaraan' => 'ID', 'kelurahan' => 'Karet Semanggi',
            'id_wilayah' => '316099', 'id_jenis_tinggal' => '93', 'id_alat_transportasi' => '94', 'penerima_kps' => 0,
            'nama_ibu_kandung' => 'Maria Ibu Kandung', 'id_kebutuhan_khusus_mahasiswa' => '0', 'handphone' => '0812-3456-7890',
        ]);

    $ref = portalAsTenant($world['university'], fn () => IntegrationExternalReference::query()->sole());
    expect($ref->external_id)->toBe('uuid-mhs-fiktif-1')->and($ref->external_entity)->toBe('InsertBiodataMahasiswa');

    // Registrasi bergantung pada id_mahasiswa di atas (external_ref) — preview kini menemukan induknya.
    $registration = intMapping($world, 'pddikti_neo_feeder', 'student_registration', 'InsertRiwayatPendidikanMahasiswa');
    $row = intAs($world, $world['admin'])->postJson("/api/v1/integration/mappings/{$registration->id}/preview")->assertOk()->json('data.rows.0');
    expect($row['errors'])->not->toHaveKey('id_mahasiswa')
        ->and($row['payload']['id_perguruan_tinggi'])->toBe('pt-uuid-fiktif')
        ->and($row['errors'])->toHaveKey('biaya_masuk'); // belum ada tagihan KEU entry_fee → tidak dikarang
});

test('a provider-side rejection keeps the Neo Feeder message and creates no reference', function () {
    $world = intWorld();
    nfFake([
        'GetToken' => nfOk(['token' => 'tok-1']),
        'GetProfilPT' => nfOk([]),
        'InsertMataKuliah' => ['error_code' => 200, 'error_desc' => 'Kode mata kuliah sudah ada', 'data' => []],
    ]);
    nfReady($world);
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')->assertOk();
    portalCourse($world, ['code' => 'IF101', 'credits' => 3]);
    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/pddikti_neo_feeder/code-sets/study_program/value-maps', [
        'maps' => [['internal_value' => (string) $world['program']->code, 'external_value' => 'prodi-uuid-fiktif']],
    ])->assertOk();
    $mapping = intMapping($world, 'pddikti_neo_feeder', 'course', 'InsertMataKuliah');
    intActivate($world, $mapping);

    $batchId = intCreateBatch($world, $mapping, submit: true)->assertCreated()->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk();

    $record = portalAsTenant($world['university'], fn () => IntegrationSyncRecord::query()->where('integration_sync_batch_id', $batchId)->sole());
    expect($record->status)->toBe(SyncStatus::Rejected)->and($record->last_error_message)->toContain('Kode mata kuliah sudah ada')
        ->and(portalAsTenant($world['university'], fn () => IntegrationExternalReference::query()->count()))->toBe(0);
});

test('update operations send key and record separately and use the composite key as external id', function () {
    $world = intWorld();
    $calls = [];
    nfFake(['GetToken' => nfOk(['token' => 'tok-1']), 'UpdateNilaiPerkuliahanKelas' => nfOk(['id_kelas_kuliah' => 'k-1'])], $calls);
    nfReady($world);

    $result = portalAsTenant($world['university'], function () {
        $registry = app(ProviderRegistry::class);

        return app(NeoFeederAdapter::class)->execute($registry->context($registry->provider('pddikti_neo_feeder')), new OperationRequest(
            'UpdateNilaiPerkuliahanKelas', OperationType::Update,
            payload: ['nilai_angka' => 85.0, 'nilai_indeks' => 4.0, 'nilai_huruf' => 'A'],
            key: ['id_registrasi_mahasiswa' => 'reg-1', 'id_kelas_kuliah' => 'k-1'],
            keyFields: ['id_registrasi_mahasiswa', 'id_kelas_kuliah'],
        ));
    });

    $body = collect($calls)->firstWhere('act', 'UpdateNilaiPerkuliahanKelas')['body'];
    expect($body['key'])->toBe(['id_registrasi_mahasiswa' => 'reg-1', 'id_kelas_kuliah' => 'k-1'])
        ->and($body['record'])->toEqual(['nilai_angka' => 85.0, 'nilai_indeks' => 4.0, 'nilai_huruf' => 'A'])
        ->and($result->externalId)->toBe('reg-1|k-1');
});

test('reference data is pulled from Neo Feeder (not hard-coded) and a changed response shape is reported', function () {
    $world = intWorld();
    nfFake([
        'GetToken' => nfOk(['token' => 'tok-1']),
        'GetProfilPT' => nfOk([]),
        'GetAgama' => nfOk([['id_agama' => 91, 'nama_agama' => 'Agama Fiktif A'], ['id_agama' => 92, 'nama_agama' => 'Agama Fiktif B']]),
        'GetJenisTinggal' => nfOk([['kode' => 1, 'nama' => 'x']]),
    ]);
    nfReady($world);
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/test-connection')->assertOk();

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/code-sets/religion/pull')->assertOk()->assertJsonPath('data.rows', 2);
    $values = portalAsTenant($world['university'], fn () => IntegrationReferenceValue::query()->orderBy('external_value')->get());
    expect($values->pluck('external_value')->all())->toBe(['91', '92'])->and($values->first()->external_label)->toBe('Agama Fiktif A');

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/pddikti_neo_feeder/code-sets/residence_type/pull')
        ->assertStatus(502)->assertJsonPath('errors.code', 'VERSION_MISMATCH');

    $codeSet = intAs($world, $world['admin'])->getJson('/api/v1/integration/providers/pddikti_neo_feeder/code-sets/residence_type')->assertOk()->json('data');
    expect(array_column($codeSet['internal_values'], 'value'))->toContain('orang_tua', 'kos', 'asrama');
});
