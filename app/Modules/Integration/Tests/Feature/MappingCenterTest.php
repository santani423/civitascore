<?php

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Modules\Academic\Enums\KrsSubmissionStatus;
use Modules\Academic\Enums\LetterGrade;
use Modules\Academic\Models\KrsSubmission;
use Modules\Finance\Enums\BillGroup;
use Modules\Finance\Enums\FeeCategory;
use Modules\Finance\Enums\InvoiceLineType;
use Modules\Finance\Models\FeeComponent;
use Modules\Finance\Services\InvoiceWriter;
use Modules\Integration\Sources\EntitySourceRegistry;
use Modules\Integration\Sources\FeeAggregator;
use Modules\Integration\Support\IntegrationPermission;
use Modules\Tenancy\Enums\MembershipType;

require_once __DIR__.'/../Support/integration_helpers.php';

beforeEach(fn () => Http::preventStrayRequests());

test('mapping definitions reject unknown fields, transforms and unsafe validation rules', function () {
    $world = intWorld();

    intAs($world, $world['admin'])->postJson('/api/v1/integration/mappings', [
        'provider_code' => 'mock', 'internal_entity' => 'student', 'external_entity' => 'mock.student.upsert',
        'fields' => [
            ['internal_field' => 'password_hash', 'external_field' => 'nim', 'required' => true],
            ['internal_field' => 'name', 'external_field' => 'nama', 'transform' => 'eval:php', 'required' => true],
            ['internal_field' => 'nim', 'external_field' => 'kode', 'validation' => 'exists:users,email', 'required' => false],
        ],
    ])->assertStatus(422)->assertJsonValidationErrors(['fields.0.internal_field', 'fields.1.transform', 'fields.2.validation']);

    intAs($world, $world['admin'])->postJson('/api/v1/integration/mappings', [
        'provider_code' => 'pddikti_neo_feeder', 'internal_entity' => 'student', 'external_entity' => 'DeleteBiodataMahasiswa',
        'fields' => [['internal_field' => 'nim', 'external_field' => 'nim', 'required' => true]],
    ])->assertStatus(422)->assertJsonValidationErrors(['external_entity']);
});

test('editing an active mapping creates a new draft version and activation retires the old one', function () {
    $world = intWorld();
    $mapping = intMapping($world, 'mock', 'student', 'mock.student.upsert');
    intActivate($world, $mapping);

    $fields = $mapping->fields;
    $fields[] = ['internal_field' => 'email', 'external_field' => 'email', 'required' => false, 'transform' => 'lower', 'validation' => 'email', 'privacy' => 'personal'];
    $v2 = intAs($world, $world['admin'])->putJson("/api/v1/integration/mappings/{$mapping->id}", ['fields' => $fields])->assertOk()->json('data');
    expect($v2['version'])->toBe(2)->and($v2['status'])->toBe('draft')->and($mapping->refresh()->status->value)->toBe('active');

    // Operator tanpa izin approve tidak dapat mengaktifkan.
    intAs($world, $world['operator'])->postJson("/api/v1/integration/mappings/{$v2['id']}/activate")->assertForbidden();
    intAs($world, $world['admin'])->postJson("/api/v1/integration/mappings/{$v2['id']}/activate")->assertOk()->assertJsonPath('data.status', 'active');
    expect($mapping->refresh()->status->value)->toBe('retired');

    intAs($world, $world['admin'])->putJson("/api/v1/integration/mappings/{$mapping->id}", ['notes' => 'x'])->assertStatus(409);
    intAs($world, $world['admin'])->getJson("/api/v1/integration/mappings/{$v2['id']}")->assertOk()->assertJsonCount(2, 'data.versions');
});

test('the entity catalog exposes internal fields with privacy classes for the Mapping Center', function () {
    $world = intWorld();
    $entities = collect(intAs($world, $world['admin'])->getJson('/api/v1/integration/entities')->assertOk()->json('data.entities'))->keyBy('entity');

    expect($entities->keys()->all())->toEqualCanonicalizing(array_keys(EntitySourceRegistry::SOURCES))
        ->and($entities['student']['fields']['nik']['privacy'])->toBe('sensitive')
        ->and($entities['student_term_activity']['fields'])->toHaveKeys(['ips', 'ipk', 'term_fee']);

    // Pembuat batch tanpa izin mapping tetap bisa memilih mapping & filter; opsi filter hanya milik tenant ini.
    $creator = User::factory()->create();
    portalGrant($world, $creator, [IntegrationPermission::SYNC_READ, IntegrationPermission::SYNC_CREATE], MembershipType::Staff);
    $options = intAs($world, $creator)->getJson('/api/v1/integration/entities')->assertOk()->json('data.filter_options');
    intAs($world, $creator)->getJson('/api/v1/integration/mappings')->assertOk();
    intAs($world, $creator)->getJson('/api/v1/integration/mappings/'.intMapping($world, 'mock', 'student', 'mock.student.upsert')->id)->assertForbidden();

    expect(collect($options['study_program_id'])->pluck('value')->all())->toBe([$world['program']->id])
        ->and(collect($options['academic_term_id'])->pluck('value')->all())->toContain($world['term']->id);
});

test('AKM source takes IPS/IPK from the KHS calculation and the semester fee from KEU term_fee invoices only', function () {
    $world = intWorld();
    $course = portalCourse($world, ['credits' => 3]);
    portalGraded($world, $world['student'], $world['term'], $course, LetterGrade::A, 90.0);

    portalAsTenant($world['university'], function () use ($world) {
        KrsSubmission::factory()->create([
            'university_id' => $world['university']->id, 'student_id' => $world['student']->id,
            'academic_term_id' => $world['term']->id, 'status' => KrsSubmissionStatus::Approved,
        ]);
        $termFee = FeeComponent::query()->create(['code' => 'BPP', 'name' => 'BPP', 'category' => FeeCategory::TuitionFixed, 'pddikti_category' => 'term_fee']);
        $other = FeeComponent::query()->create(['code' => 'WISUDA', 'name' => 'Wisuda', 'category' => FeeCategory::Graduation, 'pddikti_category' => 'none']);
        app(InvoiceWriter::class)->create($world['student'], $world['term'], BillGroup::Registration, [
            ['line_type' => InvoiceLineType::Charge, 'description' => 'BPP', 'amount_cents' => 450000000, 'fee_component_id' => $termFee->id],
            ['line_type' => InvoiceLineType::Charge, 'description' => 'Wisuda', 'amount_cents' => 100000000, 'fee_component_id' => $other->id],
        ], now()->addDays(14), null);
    });

    $attributes = portalAsTenant($world['university'], function () {
        $source = app(EntitySourceRegistry::class)->get('student_term_activity');

        return $source->attributes($source->query([])->firstOrFail());
    });

    expect((float) $attributes['ips'])->toBe(4.0)->and((float) $attributes['ipk'])->toBe(4.0)
        ->and($attributes['term_fee'])->toBe('4500000.00')
        ->and(portalAsTenant($world['university'], fn () => FeeAggregator::forStudent($world['student']->id, $world['term']->id, 'entry_fee')))->toBeNull();
});
