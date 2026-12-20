<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Support\Facades\Storage;
use Modules\Admission\Models\AdmissionDecision;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\ApplicationAnswer;
use Modules\Admission\Models\FormField;
use Modules\Admission\Models\ReRegistration;
use Modules\Admission\Tests\Support\PmbWorld;

/*
 * Tahap 2 — 4.2: field bersyarat (`visibility_rule`) & field template tahap
 * daftar ulang. Field tersembunyi tidak diwajibkan; portal menerima konteks
 * aturan yang sama dengan server; jawaban daftar ulang divalidasi & field
 * sensitif dienkripsi (sebelumnya disimpan apa adanya).
 */

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
    config(['pmb.captcha.driver' => 'none']);
});

/** @param  array<string, mixed>  $attributes */
function pmbAddField(PmbWorld $w, string $templateId, array $attributes): FormField
{
    return FormField::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $w->university->getKey(), 'form_template_id' => $templateId, 'section' => 'tambahan', 'stage' => 'application',
        'type' => 'text', 'is_required' => false, 'is_sensitive' => false, 'sort_order' => 0, ...$attributes,
    ]);
}

it('hanya mewajibkan field bersyarat yang sedang tampil dan mengirim konteks aturan ke portal', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);

    pmbAddField($w, $cfg['template'], ['key' => 'kip_reason', 'label' => 'Alasan KIP', 'is_required' => true, 'visibility_rule' => ['field' => 'path.category', 'op' => 'eq', 'value' => 'kip_affirmation']]);
    pmbAddField($w, $cfg['template'], ['key' => 'has_job', 'label' => 'Sudah bekerja', 'type' => 'checkbox', 'sort_order' => 1]);
    pmbAddField($w, $cfg['template'], ['key' => 'employer', 'label' => 'Nama tempat kerja', 'is_required' => true, 'sort_order' => 2, 'visibility_rule' => ['all' => [['field' => 'has_job', 'op' => 'eq', 'value' => '1']]]]);
    pmbAddField($w, $cfg['template'], ['key' => 'secret_code', 'label' => 'Kode rahasia', 'is_sensitive' => true, 'sort_order' => 3]);

    $token = pmbApplicantToken($w, 'budi@example.test');
    // Helper memastikan can_submit = true: dua field wajib yang tersembunyi tidak menghalangi.
    $id = pmbSubmitApplication($w, $token, $cfg['wavePath'], 85, submit: false);

    $detail = pmbOk($w->asApplicant($token, 'GET', "applications/{$id}"))->json('data');
    expect($detail['rule_context']['path']['category'])->toBe('regular')
        ->and($detail['rule_context']['info_source'])->toBe('website')
        ->and(collect($detail['schema']['fields'])->firstWhere('key', 'employer')['visibility_rule'])->not->toBeNull();

    // Pendaftar mencentang "sudah bekerja" → "Nama tempat kerja" menjadi wajib.
    pmbOk($w->asApplicant($token, 'PUT', "applications/{$id}/answers", ['answers' => ['has_job' => true, 'secret_code' => 'RAHASIA-77'], 'lock_version' => $detail['lock_version']]));
    $completeness = pmbOk($w->asApplicant($token, 'GET', "applications/{$id}/completeness"))->json('data');
    $missing = collect($completeness['steps'])->flatMap(fn ($s) => $s['missing'])->pluck('field')->all();
    expect($completeness['can_submit'])->toBeFalse()
        ->and($missing)->toContain('employer')
        ->and($missing)->not->toContain('kip_reason');

    // Konteks untuk portal memakai bentuk nilai tersimpan ('1') & menyamarkan field sensitif.
    $detail = pmbOk($w->asApplicant($token, 'GET', "applications/{$id}"))->json('data');
    expect($detail['rule_context']['has_job'])->toBe('1')
        ->and($detail['rule_context']['secret_code'])->toBe('••••')
        ->and(json_encode($detail))->not->toContain('RAHASIA-77');

    pmbOk($w->asApplicant($token, 'PUT', "applications/{$id}/answers", ['answers' => ['employer' => 'PT Maju'], 'lock_version' => $detail['lock_version']]));
    expect(pmbOk($w->asApplicant($token, 'GET', "applications/{$id}/completeness"))->json('data.can_submit'))->toBeTrue();
});

it('menampilkan, memvalidasi, dan mewajibkan field tahap daftar ulang', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);

    pmbAddField($w, $cfg['template'], ['stage' => 're_registration', 'section' => 'kemahasiswaan', 'key' => 'shirt_fit', 'label' => 'Potongan kaos', 'type' => 'select', 'is_required' => true, 'options' => [['value' => 'reguler', 'label' => 'Reguler'], ['value' => 'longgar', 'label' => 'Longgar']]]);
    pmbAddField($w, $cfg['template'], ['stage' => 're_registration', 'section' => 'kemahasiswaan', 'key' => 'bpjs_number', 'label' => 'Nomor BPJS', 'is_sensitive' => true, 'sort_order' => 1]);
    pmbAddField($w, $cfg['template'], ['stage' => 're_registration', 'section' => 'kemahasiswaan', 'key' => 'needs_support', 'label' => 'Butuh layanan disabilitas', 'type' => 'checkbox', 'sort_order' => 2]);
    pmbAddField($w, $cfg['template'], ['stage' => 're_registration', 'section' => 'kemahasiswaan', 'key' => 'support_detail', 'label' => 'Rincian layanan', 'type' => 'textarea', 'is_required' => true, 'sort_order' => 3, 'visibility_rule' => ['field' => 'needs_support', 'op' => 'eq', 'value' => '1']]);

    $token = pmbApplicantToken($w, 'budi@example.test');
    $id = pmbSubmitApplication($w, $token, $cfg['wavePath'], 85);

    // Langsung ke status daftar ulang terkonfirmasi (alur seleksi diuji di AdmissionEndToEndTest).
    $w->tenant();
    $application = Application::query()->withoutGlobalScopes()->findOrFail($id);
    $decision = AdmissionDecision::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $application->university_id, 'application_id' => $id, 'decision' => 'accepted', 'source' => 'selection_run',
        'study_program_id' => $w->program->getKey(), 'study_system_id' => $w->system->getKey(), 'publication_status' => 'published', 'published_at' => now(),
    ]);
    ReRegistration::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $application->university_id, 'application_id' => $id, 'decision_id' => $decision->getKey(),
        'status' => 'confirmed', 'confirmed_at' => now(), 'deadline_at' => now()->addDays(7),
    ]);

    $rr = pmbOk($w->asApplicant($token, 'GET', "applications/{$id}/re-registration"))->json('data');
    expect(collect($rr['fields'])->pluck('key')->all())->toBe(['shirt_fit', 'bpjs_number', 'needs_support', 'support_detail'])
        ->and(collect($rr['missing_fields'])->pluck('field')->all())->toBe(['shirt_fit'])
        ->and($rr['rule_context'])->toHaveKey('nationality');

    // Opsi di luar daftar ditolak (sebelumnya tersimpan apa adanya).
    $w->asApplicant($token, 'PUT', "applications/{$id}/re-registration/data", ['answers' => ['shirt_fit' => 'jumbo'], 'lock_version' => $rr['lock_version']])
        ->assertStatus(422)->assertJsonValidationErrors(['answers.shirt_fit'], 'errors');

    $saved = pmbOk($w->asApplicant($token, 'PUT', "applications/{$id}/re-registration/data", [
        'answers' => ['shirt_fit' => 'longgar', 'bpjs_number' => '0001234567890', 'needs_support' => true], 'lock_version' => $rr['lock_version'],
    ]));

    $stored = ApplicationAnswer::query()->withoutGlobalScopes()->where('application_id', $id)->with('field')->get()->keyBy(fn ($a) => $a->field->key);
    expect($stored['bpjs_number']->value_text)->not->toBe('0001234567890')
        ->and(decrypt($stored['bpjs_number']->value_text))->toBe('0001234567890')
        ->and($stored['needs_support']->value_text)->toBe('1');

    // Centang "butuh layanan" memunculkan field wajib berikutnya; nilai sensitif tidak dikirim balik.
    $rr = pmbOk($w->asApplicant($token, 'GET', "applications/{$id}/re-registration"))->json('data');
    expect(collect($rr['missing_fields'])->pluck('field')->all())->toBe(['support_detail'])
        ->and($rr['answers']['bpjs_number'])->toBe('••••')
        ->and($rr['answers']['shirt_fit'])->toBe('longgar')
        ->and(json_encode($rr))->not->toContain('0001234567890');

    $submit = $w->asApplicant($token, 'POST', "applications/{$id}/re-registration/submit", ['lock_version' => $saved->json('data.lock_version')]);
    $submit->assertStatus(422);
    expect($submit->json('errors.unmet_checks') ?? $submit->json('errors.details.unmet_checks') ?? $submit->json())->toContain('ADDITIONAL_FIELDS_COMPLETE');
});
