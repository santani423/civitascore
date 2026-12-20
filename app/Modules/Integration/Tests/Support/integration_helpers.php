<?php

use App\Models\User;
use Illuminate\Testing\TestResponse;
use Modules\Academic\Models\Student;
use Modules\Academic\Models\StudentProfile;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Services\DefaultMappings;
use Modules\Integration\Services\ProviderRegistry;
use Modules\Integration\Support\IntegrationPermission;
use Modules\Tenancy\Enums\MembershipType;

/*
| Dunia uji Integration Center. Semua provider nasional di test ini memakai
| mock atau Http::fake — TIDAK PERNAH kredensial/URL production nyata.
*/

const INT_FAKE_PASSWORD = 'fake-neofeeder-password-XYZ-123';
const INT_FAKE_MOCK_KEY = 'mock-dummy-api-key-0001';

/** @return array<string, mixed> */
function intWorld(): array
{
    $world = portalWorld(actingAs: false);
    $read = [IntegrationPermission::PROVIDERS_READ, IntegrationPermission::MAPPINGS_READ, IntegrationPermission::SYNC_READ];

    $admin = User::factory()->create(['name' => 'Admin Integrasi']);
    portalGrant($world, $admin, IntegrationPermission::all(), MembershipType::Staff);
    $operator = User::factory()->create(['name' => 'Operator Akademik']);
    portalGrant($world, $operator, [...$read, IntegrationPermission::SYNC_CREATE, IntegrationPermission::SYNC_UPDATE], MembershipType::Staff);
    $approver = User::factory()->create(['name' => 'Pejabat Penyetuju']);
    portalGrant($world, $approver, [...$read, IntegrationPermission::SYNC_APPROVE], MembershipType::Staff);

    portalAsTenant($world['university'], function (): void {
        app(ProviderRegistry::class)->ensureProviders();
        app(DefaultMappings::class)->install();
    });

    return $world + compact('admin', 'operator', 'approver');
}

function intAs(array $world, User $user): mixed
{
    return test()->actingAs($user)->withHeaders(portalHeaders($world));
}

function intProvider(array $world, string $code): IntegrationProvider
{
    return portalAsTenant($world['university'], fn () => IntegrationProvider::query()->where('code', $code)->firstOrFail());
}

function intMapping(array $world, string $provider, string $entity, string $external): IntegrationMapping
{
    return portalAsTenant($world['university'], fn () => IntegrationMapping::query()->where('provider_code', $provider)
        ->where('internal_entity', $entity)->where('external_entity', $external)->latest('version')->firstOrFail());
}

/** Aktifkan mapping draft lewat API (Integration Admin). */
function intActivate(array $world, IntegrationMapping $mapping): void
{
    if ($mapping->status === MappingStatus::Active) {
        return;
    }

    intAs($world, $world['admin'])->postJson("/api/v1/integration/mappings/{$mapping->id}/activate")->assertOk();
}

/** Siapkan mock provider: kredensial dummy, aktif, uji koneksi berhasil, mapping mahasiswa aktif. */
function intMockReady(array $world, array $simulate = []): IntegrationProvider
{
    $as = intAs($world, $world['admin']);

    if ($simulate !== []) {
        $as->putJson('/api/v1/integration/providers/mock', ['settings' => ['simulate' => $simulate]])->assertOk();
    }

    $as->postJson('/api/v1/integration/providers/mock/credentials', [
        'environment' => 'sandbox', 'credential_type' => 'API_KEY', 'secrets' => ['api_key' => INT_FAKE_MOCK_KEY],
    ])->assertCreated();
    $as->postJson('/api/v1/integration/providers/mock/enable')->assertOk();
    $as->postJson('/api/v1/integration/providers/mock/test-connection')->assertOk()->assertJsonPath('data.ok', true);

    intActivate($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'));

    return intProvider($world, 'mock');
}

function intSimulate(array $world, array $simulate): void
{
    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/mock', ['settings' => ['simulate' => $simulate]])->assertOk();
    // Mengubah konfigurasi mereset status koneksi → uji ulang (perilaku yang disengaja).
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/test-connection');
}

/** Buat batch lewat API sebagai operator dan kembalikan respons. */
function intCreateBatch(array $world, IntegrationMapping $mapping, array $filters = [], bool $submit = false): TestResponse
{
    return intAs($world, $world['operator'])->postJson('/api/v1/integration/batches', ['mapping_id' => $mapping->id, 'filters' => $filters, 'submit' => $submit]);
}

/** Profil PDDikti lengkap (data daftar ulang) untuk mahasiswa. */
function intProfile(array $world, Student $student, array $overrides = []): StudentProfile
{
    return portalAsTenant($world['university'], fn () => StudentProfile::query()->create([
        'university_id' => $world['university']->id,
        'student_id' => $student->id,
        'nik' => '3171234567890001',
        'nationality' => 'ID',
        'religion' => 'Katolik',
        'mother_name' => 'Maria Ibu Kandung',
        'father_name' => 'Yosef Ayah',
        'nisn' => '0012345678',
        'region_code' => '316000',
        'address_line' => 'Jl. Jenderal Sudirman 51',
        'village' => 'Karet Semanggi',
        'postal_code' => '12930',
        'pddikti_extra' => ['residence_type' => 'kos', 'transportation' => 'motor', 'kps_recipient' => false],
        ...$overrides,
    ]));
}
