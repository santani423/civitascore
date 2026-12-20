<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Modules\Admission\Models\CbtQuestion;
use Modules\Admission\Support\SimpleXlsx;
use Modules\Admission\Tests\Support\PmbWorld;

/*
 * Audit temuan 12: soal CBT dapat diimpor dari CSV/XLSX (semua-atau-tidak,
 * galat per baris) dan disalin dari jadwal CBT lain sebagai bank soal.
 */

beforeEach(function (): void {
    Storage::fake('local');
    config(['pmb.storage_disk' => 'local']);
});

function cbtSchedule(PmbWorld $w, array $cfg, string $title): string
{
    $component = collect(pmbOk($w->asStaff('admission_selection_committee', 'GET', "selection-schemes/{$cfg['scheme']}"))->json('data.components'))->firstWhere('code', 'TPA');

    return pmbOk($w->asStaff('admission_administrator', 'POST', "waves/{$cfg['wave']}/exam-schedules", [
        'selection_component_id' => $component['id'], 'wave_path_ids' => [$cfg['wavePath']], 'mode' => 'cbt', 'title' => $title, 'exam_date' => now()->toDateString(), 'cbt_duration_minutes' => 60,
    ]))->json('data.id');
}

it('mengimpor soal dari CSV (titik koma, BOM, sel multibaris) dan menolak seluruh berkas bila ada baris salah', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w, withCbt: true);
    $schedule = cbtSchedule($w, $cfg, 'TPA Gelombang 1');

    $bad = "soal;opsi_a;opsi_b;kunci\nIbu kota Indonesia?;Bandung;Jakarta;B\n;Satu;Dua;A\n2+2=?;3;4;C\n";
    $w->asStaff('admission_administrator', 'POST', "exam-schedules/{$schedule}/cbt-questions/import", ['file' => UploadedFile::fake()->createWithContent('soal.csv', $bad)])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['rows.3' => 'Baris 3: teks soal kosong.', 'rows.4' => 'Baris 4: kunci jawaban harus huruf salah satu opsi yang terisi.']);
    $w->tenant();
    expect(CbtQuestion::query()->withoutGlobalScopes()->where('schedule_id', $schedule)->count())->toBe(0);

    $good = "\xEF\xBB\xBFSoal;Opsi_A;Opsi_B;Opsi_C;Kunci;Poin\n\"Perhatikan teks berikut:\nAir mendidih pada suhu?\";90 °C;100 °C;110 °C;b;2\nIbu kota Indonesia?;Bandung;Jakarta;;B;\n";
    $result = pmbOk($w->asStaff('admission_administrator', 'POST', "exam-schedules/{$schedule}/cbt-questions/import", ['file' => UploadedFile::fake()->createWithContent('soal.csv', $good)]))->json('data');
    expect($result)->toBe(['imported' => 2, 'replaced' => 0]);

    $list = pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$schedule}/cbt-questions"))->json('data');
    expect($list)->toHaveCount(2)
        ->and($list[0]['question'])->toBe("Perhatikan teks berikut:\nAir mendidih pada suhu?")
        ->and($list[0]['options'])->toHaveCount(3)
        ->and($list[0]['correct_option'])->toBe('B')
        ->and((float) $list[0]['points'])->toBe(2.0)
        ->and($list[1]['options'])->toHaveCount(2);
});

it('mengimpor XLSX dengan opsi ganti seluruh soal', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w, withCbt: true);
    $schedule = cbtSchedule($w, $cfg, 'TPA Gelombang 1');
    pmbOk($w->asStaff('admission_administrator', 'POST', "exam-schedules/{$schedule}/cbt-questions", ['question' => 'Lama', 'correct_option' => 'A', 'options' => [['key' => 'A', 'text' => 'Ya'], ['key' => 'B', 'text' => 'Tidak']]]));

    $path = tempnam(sys_get_temp_dir(), 'cbt').'.xlsx';
    SimpleXlsx::write($path, ['soal', 'opsi_a', 'opsi_b', 'kunci', 'poin'], [['Benar atau salah: bumi bulat.', 'Benar', 'Salah', 'A', '1']]);
    $result = pmbOk($w->asStaff('admission_administrator', 'POST', "exam-schedules/{$schedule}/cbt-questions/import", [
        'file' => new UploadedFile($path, 'soal.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true), 'replace' => true,
    ]))->json('data');
    @unlink($path);

    expect($result)->toBe(['imported' => 1, 'replaced' => 1]);
    $list = pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$schedule}/cbt-questions"))->json('data');
    expect(collect($list)->pluck('question')->all())->toBe(['Benar atau salah: bumi bulat.']);
});

it('menyalin bank soal dari jadwal CBT lain tanpa menautkan keduanya', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w, withCbt: true);
    $source = cbtSchedule($w, $cfg, 'TPA Gelombang 1');
    $target = cbtSchedule($w, $cfg, 'TPA Susulan');
    foreach (['Soal satu', 'Soal dua'] as $q) {
        pmbOk($w->asStaff('admission_administrator', 'POST', "exam-schedules/{$source}/cbt-questions", ['question' => $q, 'correct_option' => 'B', 'points' => 2, 'options' => [['key' => 'A', 'text' => 'x'], ['key' => 'B', 'text' => 'y']]]));
    }

    $sources = pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$target}/cbt-question-sources"))->json('data');
    expect($sources)->toBe([['id' => $source, 'title' => 'TPA Gelombang 1', 'exam_date' => now()->toDateString(), 'questions_count' => 2]]);

    pmbOk($w->asStaff('admission_administrator', 'POST', "exam-schedules/{$target}/cbt-questions/copy-from/{$source}"))->assertJsonPath('data.imported', 2);
    $copied = pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$target}/cbt-questions"))->json('data');
    expect(collect($copied)->pluck('question')->all())->toBe(['Soal satu', 'Soal dua'])
        ->and($copied[0]['correct_option'])->toBe('B');

    // Salinan berdiri sendiri: mengubah soal sumber tidak mengubah jadwal tujuan.
    $first = pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$source}/cbt-questions"))->json('data.0.id');
    pmbOk($w->asStaff('admission_administrator', 'PATCH', "cbt-questions/{$first}", ['question' => 'Soal satu (revisi)']));
    expect(pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$target}/cbt-questions"))->json('data.0.question'))->toBe('Soal satu');

    $w->asStaff('admission_administrator', 'POST', "exam-schedules/{$target}/cbt-questions/copy-from/{$target}")->assertStatus(422);
    $w->asStaff('admission_verifier', 'POST', "exam-schedules/{$target}/cbt-questions/copy-from/{$source}")->assertForbidden();
});
