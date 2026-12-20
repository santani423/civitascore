<?php

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\AccessStatus;
use Modules\Integration\Enums\CapabilityVerification;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Sources\EntitySourceRegistry;
use Modules\Integration\Support\IntegrationPermission;
use Modules\Tenancy\Enums\MembershipType;
use Modules\UserManagement\Database\Seeders\OrganizationalRoleSeeder;
use Modules\UserManagement\Database\Seeders\RolePermissionSeeder;
use Modules\UserManagement\Models\Permission;
use Modules\UserManagement\Models\Role;

require_once __DIR__.'/../Support/integration_helpers.php';

beforeEach(fn () => Http::preventStrayRequests());

test('every integration permission is seeded and credentials are granted only to Integration Admin', function () {
    $this->seed([RolePermissionSeeder::class, OrganizationalRoleSeeder::class]);

    expect(array_diff(IntegrationPermission::all(), Permission::query()->pluck('slug')->all()))->toBe([]);

    $admin = Role::query()->where('slug', 'integration_administrator')->whereNull('university_id')->firstOrFail();
    expect(array_diff(IntegrationPermission::all(), $admin->permissions()->pluck('slug')->all()))->toBe([]);

    $credentialHolders = Role::query()->whereNull('university_id')->whereNot('slug', 'super_admin')
        ->whereHas('permissions', fn ($q) => $q->where('slug', 'like', 'integration_credentials.%'))->pluck('slug')->all();
    expect($credentialHolders)->toBe(['integration_administrator']);
});

test('every permission referenced by integration routes exists in the catalog', function () {
    $slugs = collect(Route::getRoutes()->getRoutes())
        ->filter(fn ($route) => str_starts_with($route->getActionName(), 'Modules\\Integration\\'))
        ->flatMap(fn ($route) => collect($route->gatherMiddleware())
            ->filter(fn ($m) => is_string($m) && str_starts_with($m, 'permission:'))
            ->flatMap(fn ($m) => explode(',', substr($m, strlen('permission:')))))
        ->unique()->values()->all();

    expect($slugs)->not->toBeEmpty()->and(array_diff($slugs, IntegrationPermission::all()))->toBe([]);
});

test('integration endpoints require authentication, permission, and tenant membership', function () {
    $world = intWorld();

    $this->getJson('/api/v1/integration/providers', portalHeaders($world))->assertUnauthorized();

    $outsider = User::factory()->create();
    portalGrant($world, $outsider, ['students.read'], MembershipType::Staff);
    intAs($world, $outsider)->getJson('/api/v1/integration/providers')->assertForbidden();

    $other = intWorld();
    $this->actingAs($world['admin'])->withHeaders(portalHeaders($other))->getJson('/api/v1/integration/providers')->assertForbidden();
});

test('providers are isolated per university', function () {
    $a = intWorld();
    $b = intWorld();
    intAs($a, $a['admin'])->putJson('/api/v1/integration/providers/sister', ['provider_owner' => 'Biro SDM Kampus A'])->assertOk();

    expect(intProvider($b, 'sister')->provider_owner)->toBeNull()
        ->and(IntegrationProvider::query()->withoutGlobalScopes()->where('code', 'sister')->count())->toBe(2);
});

test('install creates disabled providers without production URLs and draft-only mappings, idempotently', function () {
    $world = intWorld();
    $this->artisan('integration:install', ['university' => $world['university']->code])->assertSuccessful();

    $providers = portalAsTenant($world['university'], fn () => IntegrationProvider::query()->get()->keyBy('code'));
    expect($providers->keys()->sort()->values()->all())->toBe(collect(ProviderCatalog::codes())->sort()->values()->all())
        ->and($providers->every(fn ($p) => ! $p->is_enabled && $p->production_base_url === null))->toBeTrue()
        ->and($providers['pddikti_neo_feeder']->access_status)->toBe(AccessStatus::AccessPending)
        ->and($providers['pddikti_neo_feeder']->sandbox_base_url)->toBeNull()
        ->and($providers['sister']->sandbox_base_url)->toBe('https://sister-api.kemdikbud.go.id/ws-sandbox.php/1.0')
        ->and($providers['sinta']->access_status)->toBe(AccessStatus::ResearchRequired)
        ->and($providers['dukcapil']->connection_status->value)->toBe('NOT_CONFIGURED');

    $mappings = portalAsTenant($world['university'], fn () => IntegrationMapping::query()->get());
    expect($mappings->pluck('status')->unique()->map->value->all())->toBe(['draft'])
        ->and($mappings->where('provider_code', 'pddikti_neo_feeder')->count())->toBe(11);
});

test('providers without a verified adapter cannot be enabled or promoted to granted access', function () {
    $world = intWorld();

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/sinta/enable')->assertStatus(409)->assertJsonPath('errors.code', 'PROVIDER_NOT_SUPPORTED');
    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/sinta', ['access_status' => 'ACCESS_GRANTED'])->assertStatus(422);
    intAs($world, $world['admin'])->getJson('/api/v1/integration/providers/unknown_provider')->assertNotFound();
});

test('catalog capabilities reference known entities and every documentation link is https with an official flag', function () {
    $sources = app(EntitySourceRegistry::class);

    foreach (ProviderCatalog::all() as $code => $entry) {
        foreach ($entry['capabilities'] as $capability) {
            expect($sources->has($capability['internal_entity']))->toBeTrue("{$code}: {$capability['internal_entity']}");
        }

        foreach ($entry['docs'] as $doc) {
            expect($doc['url'])->toStartWith('https://')->and($doc)->toHaveKey('official');
        }

        if ($entry['adapter'] === null) {
            expect($entry['capabilities'])->toBe([])->and($entry['default_access_status']->allowsAdapter())->toBeFalse();
        }
    }

    // Kelulusan ke Neo Feeder & tulis SISTER tidak terdokumentasi → diblokir.
    expect(ProviderCatalog::capability('pddikti_neo_feeder', 'graduation', 'InsertMahasiswaLulusDO')['verification'])->toBe(CapabilityVerification::ResearchRequired)
        ->and(ProviderCatalog::capability('sister', 'lecturer_activity', 'sister.write')['verification'] ?? CapabilityVerification::ResearchRequired)->toBe(CapabilityVerification::ResearchRequired);
});

test('production requires granted access, and NEEDS_VERIFICATION operations stay blocked in production until marked verified', function () {
    $world = intWorld();
    Http::fake(['sister-api.kemdikbud.go.id/*' => Http::response(['token' => 'tok-abc'])]);
    [$lecturer] = array_values(portalLecturer($world));
    portalAsTenant($world['university'], fn () => $lecturer->forceFill(['nidn' => '0312345678'])->save());

    $admin = fn () => intAs($world, $world['admin']);
    $admin()->putJson('/api/v1/integration/providers/sister', ['environment' => 'production'])->assertStatus(422)->assertJsonValidationErrors(['confirm_production']);
    $admin()->putJson('/api/v1/integration/providers/sister', ['environment' => 'production', 'confirm_production' => true, 'production_base_url' => 'https://sister-api.kemdikbud.go.id/ws.php/1.0'])->assertOk();
    $admin()->postJson('/api/v1/integration/providers/sister/credentials', ['environment' => 'production', 'credential_type' => 'WS_USERNAME_PASSWORD', 'secrets' => ['username' => 'u', 'password' => 'p-test', 'id_pengguna' => 'uuid-test']])->assertCreated();
    $admin()->postJson('/api/v1/integration/providers/sister/enable')->assertOk();
    $admin()->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk()->assertJsonPath('data.ok', true);
    $mapping = intMapping($world, 'sister', 'lecturer', 'referensi/sdm');
    intActivate($world, $mapping);

    intCreateBatch($world, $mapping)->assertStatus(409)->assertJsonPath('errors.code', 'PRODUCTION_ACCESS_REQUIRED');

    $admin()->putJson('/api/v1/integration/providers/sister', ['access_status' => 'ACCESS_GRANTED'])->assertOk();
    $admin()->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk();
    intCreateBatch($world, $mapping)->assertStatus(409)->assertJsonPath('errors.code', 'CAPABILITY_NOT_VERIFIED');

    $admin()->putJson('/api/v1/integration/providers/sister', ['settings' => ['verified_capabilities' => ['referensi/sdm']]])->assertOk();
    $admin()->postJson('/api/v1/integration/providers/sister/test-connection')->assertOk();
    intCreateBatch($world, $mapping)->assertCreated();
});
