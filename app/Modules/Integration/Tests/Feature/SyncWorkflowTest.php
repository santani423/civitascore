<?php

use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Modules\Academic\Models\Student;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Models\IntegrationApproval;
use Modules\Integration\Models\IntegrationAuditEvent;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationLog;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationSyncBatch;
use Modules\Integration\Models\IntegrationSyncRecord;
use Modules\Integration\Services\SyncEngine;

require_once __DIR__.'/../Support/integration_helpers.php';

/*
| Alur sinkronisasi end-to-end dengan MOCK provider (status: MOCK TESTED).
| Membuktikan: validasi, approval maker-checker, antrean, idempotensi,
| deduplikasi, retry/backoff, dead letter, konflik, dan audit.
*/

beforeEach(function () {
    Http::preventStrayRequests();
});

function intRecords(array $world, string $batchId): Collection
{
    return portalAsTenant($world['university'], fn () => IntegrationSyncRecord::query()->where('integration_sync_batch_id', $batchId)->get());
}

test('write batch goes through validation, maker-checker approval, queue, and becomes SYNCED with external refs', function () {
    $world = intWorld();
    intMockReady($world);
    $mapping = intMapping($world, 'mock', 'student', 'mock.student.upsert');

    $batch = intCreateBatch($world, $mapping)->assertCreated()
        ->assertJsonPath('data.status', 'VALIDATED')->assertJsonPath('data.valid_records', 1)->json('data');

    // Operator mengajukan; tidak boleh menyetujui (tanpa izin) — dan pembuat tidak boleh menyetujui sendiri.
    intAs($world, $world['operator'])->postJson("/api/v1/integration/batches/{$batch['id']}/submit")->assertOk()->assertJsonPath('data.status', 'PENDING_APPROVAL');
    intAs($world, $world['operator'])->postJson("/api/v1/integration/batches/{$batch['id']}/approve")->assertForbidden();

    expect(intRecords($world, $batch['id'])->pluck('status')->all())->toBe([SyncStatus::PendingApproval]);

    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batch['id']}/approve", ['note' => 'Data sudah dicek'])
        ->assertOk()->assertJsonPath('data.status', 'SYNCED')->assertJsonPath('data.synced_records', 1);

    $record = intRecords($world, $batch['id'])->first();
    expect($record->status)->toBe(SyncStatus::Synced)
        ->and($record->external_id)->toStartWith('MOCK-')
        ->and($record->attempts)->toBe(1)
        ->and($record->correlation_id)->toStartWith($batch['correlation_id']);

    $ref = portalAsTenant($world['university'], fn () => IntegrationExternalReference::query()->sole());
    expect($ref->internal_id)->toBe($world['student']->id)->and($ref->external_id)->toBe($record->external_id)->and($ref->status)->toBe('active');

    $events = portalAsTenant($world['university'], fn () => IntegrationAuditEvent::query()->pluck('event')->all());
    expect($events)->toContain('credential.stored', 'connection.tested', 'mapping.activated', 'batch.created', 'batch.submitted', 'batch.approved');

    // Panel baca-saja di halaman detail mahasiswa (tanpa tombol sinkron) memakai entity-status.
    intAs($world, $world['operator'])->getJson('/api/v1/integration/entity-status?entity=student&id='.$world['student']->id)->assertOk()
        ->assertJsonPath('data.references.0.external_id', $record->external_id)
        ->assertJsonPath('data.recent_records.0.status', 'SYNCED');
    intAs($world, $world['user'])->getJson('/api/v1/integration/entity-status?entity=student&id='.$world['student']->id)->assertForbidden();
});

test('the batch creator cannot approve their own batch even with approve permission', function () {
    $world = intWorld();
    intMockReady($world);
    $mapping = intMapping($world, 'mock', 'student', 'mock.student.upsert');

    $batchId = intAs($world, $world['admin'])->postJson('/api/v1/integration/batches', ['mapping_id' => $mapping->id, 'submit' => true])
        ->assertCreated()->assertJsonPath('data.status', 'PENDING_APPROVAL')->json('data.id');

    intAs($world, $world['admin'])->postJson("/api/v1/integration/batches/{$batchId}/approve")
        ->assertStatus(409)->assertJsonPath('errors.code', 'MAKER_CHECKER');
});

test('rejecting a batch cancels its records without contacting the provider', function () {
    $world = intWorld();
    intMockReady($world);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');

    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/reject", ['note' => 'NIK belum diverifikasi'])
        ->assertOk()->assertJsonPath('data.status', 'CANCELLED');

    expect(intRecords($world, $batchId)->pluck('status')->all())->toBe([SyncStatus::Cancelled])
        ->and(portalAsTenant($world['university'], fn () => IntegrationLog::query()->where('operation', 'mock.student.upsert')->count()))->toBe(0);
});

test('invalid records fail validation while valid ones continue (partial batch)', function () {
    $world = intWorld();
    intMockReady($world);
    portalOtherStudent($world, ['name' => '   ']); // nama kosong setelah trim → required gagal

    $batch = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'))->assertCreated()->json('data');

    expect($batch['status'])->toBe('VALIDATED')->and($batch['total_records'])->toBe(2)->and($batch['invalid_records'])->toBe(1)->and($batch['valid_records'])->toBe(1);

    $invalid = intRecords($world, $batch['id'])->firstWhere('status', SyncStatus::FailedValidation);
    expect($invalid->validation_errors)->toHaveKey('nama')->and($invalid->payload)->toBeNull();

    intAs($world, $world['operator'])->postJson("/api/v1/integration/batches/{$batch['id']}/submit")->assertOk();
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batch['id']}/approve")->assertOk()->assertJsonPath('data.synced_records', 1);
});

test('duplicate submissions are deduplicated by idempotency key and unchanged data is not resent', function () {
    $world = intWorld();
    intMockReady($world);
    $mapping = intMapping($world, 'mock', 'student', 'mock.student.upsert');

    $first = intCreateBatch($world, $mapping, submit: true)->json('data.id');
    $second = intCreateBatch($world, $mapping)->assertCreated()->json('data');

    $duplicate = intRecords($world, $second['id'])->first();
    expect($duplicate->status)->toBe(SyncStatus::Cancelled)->and($duplicate->last_error_code)->toBe('DUPLICATE')
        ->and($duplicate->duplicate_of_id)->not->toBeNull()->and($second['status'])->toBe('CANCELLED');

    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$first}/approve")->assertOk();

    // Setelah tersinkron, batch baru dengan data sama → UNCHANGED (tidak dikirim lagi).
    $third = intCreateBatch($world, $mapping)->json('data.id');
    expect(intRecords($world, $third)->first()->last_error_code)->toBe('UNCHANGED')
        ->and(portalAsTenant($world['university'], fn () => IntegrationLog::query()->where('operation', 'mock.student.upsert')->count()))->toBe(1);
});

test('processing the same record twice calls the provider only once', function () {
    $world = intWorld();
    intMockReady($world);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk();

    $record = intRecords($world, $batchId)->first();
    app(SyncEngine::class)->processRecord($record->id);
    app(SyncEngine::class)->processRecord($record->id);

    expect(portalAsTenant($world['university'], fn () => IntegrationLog::query()->where('operation', 'mock.student.upsert')->count()))->toBe(1);
});

test('transient failures wait with backoff and are retried by the scheduler until synced', function () {
    $world = intWorld();
    intMockReady($world, ['fail_first' => 2]);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk()->assertJsonPath('data.status', 'QUEUED');

    $record = intRecords($world, $batchId)->first();
    expect($record->status)->toBe(SyncStatus::RetryWait)->and($record->last_error_code)->toBe('NETWORK')
        ->and($record->attempts)->toBe(1)->and($record->next_attempt_at->isFuture())->toBeTrue();

    // Belum jatuh tempo → scheduler tidak memproses.
    $this->artisan('integration:process')->assertSuccessful();
    expect($record->refresh()->attempts)->toBe(1);

    Carbon::setTestNow(now()->addMinutes(2));
    $this->artisan('integration:process')->assertSuccessful();
    Carbon::setTestNow(now()->addMinutes(10));
    $this->artisan('integration:process')->assertSuccessful();
    Carbon::setTestNow();

    $record->refresh();
    expect($record->status)->toBe(SyncStatus::Synced)->and($record->attempts)->toBe(3);
});

test('exhausted retries land in manual review (dead letter) and can be retried with a reason', function () {
    $world = intWorld();
    intMockReady($world, ['fail_first' => 50]);
    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/mock', ['retry_max_attempts' => 2, 'retry_backoff_seconds' => [5]])->assertOk();
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/test-connection')->assertOk();

    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk();

    Carbon::setTestNow(now()->addMinute());
    $this->artisan('integration:process')->assertSuccessful();
    Carbon::setTestNow();

    $record = intRecords($world, $batchId)->first();
    expect($record->status)->toBe(SyncStatus::NeedsManualReview)->and($record->attempts)->toBe(2)
        ->and($record->last_error_message)->toContain('dead letter');
    expect(IntegrationSyncBatch::query()->withoutGlobalScopes()->find($batchId)->status)->toBe(SyncStatus::NeedsManualReview);

    intSimulate($world, ['mode' => 'ok']);
    intAs($world, $world['operator'])->postJson("/api/v1/integration/records/{$record->id}/retry", [])->assertStatus(422);
    intAs($world, $world['operator'])->postJson("/api/v1/integration/records/{$record->id}/retry", ['note' => 'Gangguan jaringan sudah pulih'])->assertOk();

    expect($record->refresh()->status)->toBe(SyncStatus::Synced);
    expect(IntegrationSyncBatch::query()->withoutGlobalScopes()->find($batchId)->status)->toBe(SyncStatus::Synced);
});

test('provider auth failure during sync marks the record FAILED_AUTH and the provider AUTH_FAILED', function () {
    $world = intWorld();
    intMockReady($world);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');

    // Kredensial ditolak setelah batch diajukan (mis. password diganti di provider).
    portalAsTenant($world['university'], function () {
        $provider = IntegrationProvider::query()->where('code', 'mock')->first();
        $provider->forceFill(['settings' => ['simulate' => ['mode' => 'auth_fail']]])->save();
    });
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk();

    expect(intRecords($world, $batchId)->first()->status)->toBe(SyncStatus::FailedAuth)
        ->and(intProvider($world, 'mock')->connection_status->value)->toBe('AUTH_FAILED');
});

test('provider rejection and provider-side conflict are recorded without creating external refs', function () {
    $world = intWorld();
    $other = portalOtherStudent($world);
    intMockReady($world, ['reject_refs' => ['student:'.$world['student']->id], 'conflict_refs' => ['student:'.$other->id]]);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk()->assertJsonPath('data.status', 'NEEDS_MANUAL_REVIEW');

    $statuses = intRecords($world, $batchId)->mapWithKeys(fn ($r) => [$r->internal_id => $r->status])->all();
    expect($statuses[$world['student']->id])->toBe(SyncStatus::Rejected)->and($statuses[$other->id])->toBe(SyncStatus::Conflict)
        ->and(portalAsTenant($world['university'], fn () => IntegrationExternalReference::query()->count()))->toBe(0);
});

test('accepted responses without an external id stay ACCEPTED and are never marked SYNCED', function () {
    $world = intWorld();
    intMockReady($world, ['no_id_refs' => ['student:'.$world['student']->id]]);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$batchId}/approve")->assertOk();

    $record = intRecords($world, $batchId)->first();
    expect($record->status)->toBe(SyncStatus::Accepted)->and($record->synced_at)->toBeNull()->and($record->external_id)->toBeNull();

    $reconciliation = intAs($world, $world['operator'])->postJson('/api/v1/integration/providers/mock/reconcile')->assertOk()->json('data');
    expect($reconciliation['accepted_unverified'])->toBe(1);
});

test('disabling the provider after approval postpones records without consuming attempts', function () {
    $world = intWorld();
    intMockReady($world);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');

    // Simulasikan worker yang belum berjalan: approve di dalam transaksi lalu nonaktifkan sebelum diproses.
    portalAsTenant($world['university'], function () use ($batchId, $world) {
        $batch = IntegrationSyncBatch::query()->findOrFail($batchId);
        Queue::fake();
        app(SyncEngine::class)->approve($batch, $world['approver']);
        IntegrationProvider::query()->where('code', 'mock')->update(['is_enabled' => false]);
    });

    $record = intRecords($world, $batchId)->first();
    app(SyncEngine::class)->processRecord($record->id);
    $record->refresh();

    expect($record->status)->toBe(SyncStatus::RetryWait)->and($record->attempts)->toBe(0)->and($record->last_error_code)->toBe('PROVIDER_DISABLED');
});

test('records stuck in SENT after a worker crash go to manual review and are never resent automatically', function () {
    $world = intWorld();
    intMockReady($world);
    $batchId = intCreateBatch($world, intMapping($world, 'mock', 'student', 'mock.student.upsert'), submit: true)->json('data.id');
    $record = intRecords($world, $batchId)->first();
    $record->forceFill(['status' => SyncStatus::Sent, 'attempts' => 1, 'next_attempt_at' => now()->subMinute()])->save();

    $this->artisan('integration:process')->assertSuccessful();

    expect($record->refresh()->status)->toBe(SyncStatus::NeedsManualReview)
        ->and($record->last_error_message)->toContain('tidak diketahui')
        ->and(portalAsTenant($world['university'], fn () => IntegrationLog::query()->where('operation', 'mock.student.upsert')->count()))->toBe(0);
});

test('changed campus data becomes a CONFLICT for insert operations and is flagged stale by reconciliation without overwriting', function () {
    $world = intWorld();
    intMockReady($world);
    $mapping = intMapping($world, 'mock', 'student', 'mock.student.upsert');
    $first = intCreateBatch($world, $mapping, submit: true)->json('data.id');
    intAs($world, $world['approver'])->postJson("/api/v1/integration/batches/{$first}/approve")->assertOk();

    portalAsTenant($world['university'], fn () => Student::query()->whereKey($world['student']->id)->update(['name' => 'Nama Baru Mahasiswa']));

    $second = intCreateBatch($world, $mapping)->json('data');
    expect($second['status'])->toBe('CONFLICT')->and(intRecords($world, $second['id'])->first()->status)->toBe(SyncStatus::Conflict);

    $result = intAs($world, $world['operator'])->postJson('/api/v1/integration/providers/mock/reconcile')->assertOk()->json('data');
    expect($result['stale'])->toBe(1)->and($result['in_sync'])->toBe(0);

    expect(portalAsTenant($world['university'], fn () => IntegrationExternalReference::query()->sole()->status))->toBe('stale')
        ->and(portalAsTenant($world['university'], fn () => Student::query()->find($world['student']->id)->name))->toBe('Nama Baru Mahasiswa');
});

test('sync is blocked until the connection is verified, the mapping is active, and the API version matches', function () {
    $world = intWorld();
    $mapping = intMapping($world, 'mock', 'student', 'mock.student.upsert');
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/credentials', ['environment' => 'sandbox', 'credential_type' => 'API_KEY', 'secrets' => ['api_key' => INT_FAKE_MOCK_KEY]])->assertCreated();
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/enable')->assertOk();
    intActivate($world, $mapping);

    // URL + kredensial terisi → CONFIGURED, bukan CONNECTED.
    expect(intProvider($world, 'mock')->connection_status->value)->toBe('CONFIGURED');
    intCreateBatch($world, $mapping)->assertStatus(409)->assertJsonPath('errors.code', 'CONNECTION_NOT_VERIFIED');

    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/test-connection')->assertOk();
    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/mock', ['api_version' => 'mock-2'])->assertOk();
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/test-connection')->assertOk();
    intCreateBatch($world, $mapping)->assertStatus(409)->assertJsonPath('errors.code', 'API_VERSION_MISMATCH');

    intAs($world, $world['admin'])->putJson('/api/v1/integration/providers/mock', ['api_version' => 'mock-1'])->assertOk();
    intAs($world, $world['admin'])->postJson('/api/v1/integration/providers/mock/test-connection')->assertOk();
    $draft = intAs($world, $world['admin'])->putJson("/api/v1/integration/mappings/{$mapping->id}", ['notes' => 'versi 2'])->assertOk()->json('data');
    expect($draft['version'])->toBe(2)->and($draft['status'])->toBe('draft');
    intCreateBatch($world, IntegrationMapping::query()->withoutGlobalScopes()->find($draft['id']))
        ->assertStatus(409)->assertJsonPath('errors.code', 'MAPPING_NOT_ACTIVE');
    intCreateBatch($world, $mapping)->assertCreated();
});

test('read and link operations are auto-approved because they do not change provider data', function () {
    $world = intWorld();
    intMockReady($world);
    [$lecturer] = array_values(portalLecturer($world));
    portalAsTenant($world['university'], fn () => $lecturer->forceFill(['nidn' => '0312345678'])->save());
    $mapping = intMapping($world, 'mock', 'lecturer', 'mock.lecturer.link');
    intActivate($world, $mapping);

    $batch = intCreateBatch($world, $mapping, submit: true)->assertCreated()->json('data');
    expect($batch['status'])->toBe('SYNCED')->and($batch['writes'])->toBeFalse();

    $approval = portalAsTenant($world['university'], fn () => IntegrationApproval::query()->sole());
    expect($approval->action)->toBe('auto_approved');
});
