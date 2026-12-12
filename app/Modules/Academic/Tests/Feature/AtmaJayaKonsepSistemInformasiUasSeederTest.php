<?php

use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Support\Facades\Storage;
use Modules\Academic\Database\Seeders\AtmaJayaKonsepSistemInformasiSeeder as KsiStudentSeeder;
use Modules\Academic\Database\Seeders\AtmaJayaKonsepSistemInformasiUasSeeder as UasSeeder;
use Modules\Academic\Models\ClassSection;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\Exam;
use Modules\Academic\Models\ExamQuestionOption;
use Modules\Academic\Models\QuestionBankItem;
use Modules\Academic\Models\QuestionBankItemOption;
use Modules\Academic\Services\QuestionBankService;
use Modules\Tenancy\Models\University;

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
});

/** Kunci jawaban resmi dari bagian akhir dokumen sumber — sengaja ditulis ulang, bukan dibaca dari seeder. */
const UAS_KSI_OFFICIAL_KEY = [
    1 => 'B', 2 => 'C', 3 => 'B', 4 => 'C', 5 => 'B', 6 => 'C', 7 => 'B', 8 => 'E', 9 => 'B', 10 => 'C',
    11 => 'B', 12 => 'C', 13 => 'B', 14 => 'A', 15 => 'C', 16 => 'C', 17 => 'B', 18 => 'D', 19 => 'B', 20 => 'C',
];

/** Pengelompokan materi dari dosen: kategori => nomor soal. */
const UAS_KSI_TOPICS = [
    'Konsep Sistem Informasi' => [1, 2],
    'Database dan SQL' => [3, 4, 5, 6],
    'Business Process Analysis' => [7],
    "Porter's Five Forces" => [8, 9, 10],
    'Office Automation System' => [11, 12],
    'Customer Relationship Management' => [13, 14, 15],
    'Transaction Processing System' => [16, 17, 18],
    'Internet of Things' => [19, 20],
];

function uasKsiCourse(): Course
{
    $uaj = University::query()->where('code', 'UAJ')->firstOrFail();

    return Course::query()->withoutGlobalScopes()
        ->where('university_id', $uaj->id)->where('code', UasSeeder::COURSE_CODE)->firstOrFail();
}

test('source data has questions 1-20 with five A-E options, the official key and the lecturer topics', function (): void {
    expect(array_keys(UasSeeder::QUESTIONS))->toBe(range(1, 20))
        ->and(array_unique(array_column(UasSeeder::QUESTIONS, 'text')))->toHaveCount(20)
        ->and(array_map(fn (array $question) => $question['answer'], UasSeeder::QUESTIONS))->toBe(UAS_KSI_OFFICIAL_KEY);

    foreach (UasSeeder::QUESTIONS as $question) {
        expect($question['options'])->toHaveCount(5)
            ->and(array_unique($question['options']))->toHaveCount(5);
    }

    foreach (UAS_KSI_TOPICS as $topic => $numbers) {
        foreach ($numbers as $number) {
            expect(UasSeeder::QUESTIONS[$number]['topic'])->toBe($topic);
        }
    }

    // Istilah teknis tetap seperti di dokumen (tidak diterjemahkan).
    $all = json_encode(UasSeeder::QUESTIONS, JSON_UNESCAPED_UNICODE);

    foreach (['Database Management System (DBMS)', 'Primary Key', 'GROUP BY', 'CRM', 'TPS', 'Internet of Things (IoT)', "Porter's Five Forces", '....'] as $term) {
        expect($all)->toContain($term);
    }
});

test('DatabaseSeeder imports all 20 UAS questions into the SFT 101 Bank Soal exactly once', function (): void {
    $this->seed(DatabaseSeeder::class);

    $course = uasKsiCourse();
    $items = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->get()->keyBy('question_text');

    expect($course->name)->toBe('Konsep Sistem Informasi')
        ->and($items)->toHaveCount(20);

    foreach (UasSeeder::QUESTIONS as $number => $question) {
        $item = $items->get($question['text']);

        expect($item)->not->toBeNull("Soal {$number} tidak ada di Bank Soal")
            ->and($item->university_id)->toBe($course->university_id)
            ->and($item->topic)->toBe($question['topic'])
            ->and((float) $item->points)->toBe(5.0);

        $options = QuestionBankItemOption::query()->withoutGlobalScopes()
            ->where('question_bank_item_id', $item->id)->orderBy('order_index')->get();

        expect($options->pluck('option_text')->all())->toBe($question['options'])
            ->and($options->pluck('order_index')->all())->toBe([0, 1, 2, 3, 4])
            ->and($options->where('is_correct', true)->map(fn ($option) => UasSeeder::OPTION_LETTERS[$option->order_index])->values()->all())
            ->toBe([UAS_KSI_OFFICIAL_KEY[$number]]);
    }

    // Diulang: tidak ada duplikasi, soal bank mata kuliah lain tidak tersentuh.
    $otherItemIds = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', '!=', $course->id)->pluck('id')->sort()->values()->all();
    $before = [QuestionBankItem::query()->withoutGlobalScopes()->count(), QuestionBankItemOption::query()->withoutGlobalScopes()->count()];

    expect($otherItemIds)->not->toBeEmpty();

    (new UasSeeder)->run();
    $this->seed(DatabaseSeeder::class);

    expect([QuestionBankItem::query()->withoutGlobalScopes()->count(), QuestionBankItemOption::query()->withoutGlobalScopes()->count()])->toBe($before)
        ->and(QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', '!=', $course->id)->pluck('id')->sort()->values()->all())->toBe($otherItemIds);
});

test('re-running the import keeps edits a lecturer made in the Bank Soal', function (): void {
    $this->seed(DatabaseSeeder::class);

    $item = QuestionBankItem::query()->withoutGlobalScopes()->where('question_text', UasSeeder::QUESTIONS[3]['text'])->sole();

    // Seperti request dari halaman Bank Soal: tenant aktif = kampus soal itu.
    app(TenantContext::class)->setUniversityId($item->university_id);
    app(QuestionBankService::class)->updateItem($item, [
        'topic' => 'Basis Data',
        'points' => 10,
        'options' => [
            ['option_text' => 'Field', 'is_correct' => false],
            ['option_text' => 'Record', 'is_correct' => true],
        ],
    ]);

    (new UasSeeder)->run();

    $item->refresh();

    expect($item->topic)->toBe('Basis Data')
        ->and((float) $item->points)->toBe(10.0)
        ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $item->id)->count())->toBe(2)
        ->and(QuestionBankItem::query()->withoutGlobalScopes()->where('question_text', UasSeeder::QUESTIONS[3]['text'])->count())->toBe(1);
});

test('the lecturer manages the 20 questions in the dashboard, and a student takes the exam without ever seeing the key', function (): void {
    $this->seed(DatabaseSeeder::class);

    $course = uasKsiCourse();
    $uaj = University::query()->whereKey($course->university_id)->sole();
    $dosen = User::query()->where('email', KsiStudentSeeder::LECTURER_EMAIL)->firstOrFail();

    // Daftar Bank Soal dosen: filter mata kuliah, urut nomor 1–20, kunci terlihat.
    $list = $this->actingAs($dosen)->withHeader('X-University-ID', $uaj->id)
        ->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id)
        ->assertApiSuccess();

    expect(array_column($list->json('data'), 'question_text'))->toBe(array_column(UasSeeder::QUESTIONS, 'text'))
        ->and($list->json('data.0.course_code'))->toBe('SFT 101')
        ->and($list->json('data.0.topic'))->toBe('Konsep Sistem Informasi')
        ->and(collect($list->json('data.0.options'))->firstWhere('is_correct', true)['option_text'])->toBe(UasSeeder::QUESTIONS[1]['options'][1]);

    $byTopic = $this->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id.'&filter[topic]='.urlencode('Database dan SQL'))
        ->assertApiSuccess();
    $bySearch = $this->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id.'&search='.urlencode("Porter's Five Forces"))
        ->assertApiSuccess();
    $topics = $this->getJson('/api/v1/question-bank/topics?course_id='.$course->id)->assertApiSuccess();

    expect(array_column($byTopic->json('data'), 'question_text'))->toBe(array_map(fn (int $n) => UasSeeder::QUESTIONS[$n]['text'], [3, 4, 5, 6]))
        ->and(array_column($bySearch->json('data'), 'question_text'))->toBe(array_map(fn (int $n) => UasSeeder::QUESTIONS[$n]['text'], [8, 10]))
        ->and($topics->json('data'))->toBe(collect(array_keys(UAS_KSI_TOPICS))->sort()->values()->all());

    // Dosen pengampu kelas SFT 101 menyusun ujian dari ke-20 soal bank.
    $section = ClassSection::query()->withoutGlobalScopes()->where('class_code', KsiStudentSeeder::CLASS_CODE)->sole();
    $exam = Exam::factory()->create([
        'university_id' => $uaj->id,
        'class_section_id' => $section->id,
        'title' => 'UAS Konsep Sistem Informasi',
        'questions_per_participant' => 20,
        'show_result_after_submission' => true,
    ]);

    $applied = $this->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
        'question_bank_item_ids' => array_column($list->json('data'), 'id'),
    ])->assertApiSuccess();

    expect($applied->json('data'))->toHaveCount(20);

    $exam->update(['is_published' => true, 'published_at' => now()]);

    // Mahasiswa peserta kelas: tidak bisa membuka Bank Soal sama sekali.
    $student = User::query()->where('email', '12026005625@student.atmajaya.com')->firstOrFail();
    $this->actingAs($student);

    $firstItemId = $list->json('data.0.id');
    $this->getJson('/api/v1/question-bank')->assertStatus(403);
    $this->getJson('/api/v1/question-bank/topics')->assertStatus(403);
    $this->getJson("/api/v1/question-bank/{$firstItemId}")->assertStatus(403);

    // Mengerjakan ujian: 20 soal x 5 opsi, tanpa kunci jawaban di respons.
    $start = $this->postJson("/api/v1/student/exams/{$exam->id}/start")->assertApiSuccess();

    expect($start->json('data.questions'))->toHaveCount(20)
        ->and(collect($start->json('data.questions'))->every(fn (array $question) => count($question['options']) === 5))->toBeTrue()
        ->and($start->getContent())->not->toContain('is_correct')
        ->and($start->getContent())->not->toContain('correct_option');

    $correctOptionIds = ExamQuestionOption::query()->withoutGlobalScopes()
        ->whereIn('exam_question_id', array_column($start->json('data.questions'), 'id'))
        ->where('is_correct', true)
        ->pluck('id', 'exam_question_id');

    foreach ($start->json('data.questions') as $question) {
        $answer = $this->putJson("/api/v1/student/exam-attempts/{$start->json('data.id')}/answer", [
            'exam_question_id' => $question['id'],
            'exam_question_option_id' => $correctOptionIds[$question['id']],
        ])->assertApiSuccess();

        expect($answer->getContent())->not->toContain('is_correct');
    }

    // Skor dihitung di backend dari kunci yang tersimpan: semua benar = 100.
    $submit = $this->patchJson("/api/v1/student/exam-attempts/{$start->json('data.id')}/submit")->assertApiSuccess();

    expect((float) $submit->json('data.score'))->toBe(100.0);
});
