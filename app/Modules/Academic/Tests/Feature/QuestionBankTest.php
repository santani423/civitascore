<?php

use App\Support\Tenancy\TenantContext;
use Modules\Academic\Enums\AnswerKeyStatus;
use Modules\Academic\Models\AcademicTerm;
use Modules\Academic\Models\ClassSection;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\Exam;
use Modules\Academic\Models\QuestionBankItem;
use Modules\Academic\Models\StudyProgram;
use Modules\Tenancy\Models\University;

function makeQuestionBankClassSectionFixture(University $university): ClassSection
{
    app(TenantContext::class)->setUniversityId($university->id);

    $program = StudyProgram::factory()->create(['university_id' => $university->id]);
    $term = AcademicTerm::factory()->create(['university_id' => $university->id, 'is_current' => true]);
    $course = Course::factory()->create(['university_id' => $university->id, 'study_program_id' => $program->id]);
    $classSection = ClassSection::factory()->create([
        'university_id' => $university->id, 'study_program_id' => $program->id,
        'academic_term_id' => $term->id, 'course_id' => $course->id,
    ]);

    app(TenantContext::class)->setUniversityId(null);

    return $classSection;
}

/**
 * @return array{item: QuestionBankItem, correctOptionId: string, wrongOptionId: string}
 */
function addQuestionBankItemFixture(University $university): array
{
    app(TenantContext::class)->setUniversityId($university->id);

    $item = QuestionBankItem::factory()->create(['university_id' => $university->id]);
    $correct = $item->options()->create(['university_id' => $university->id, 'option_text' => 'Benar', 'is_correct' => true, 'order_index' => 0]);
    $wrong = $item->options()->create(['university_id' => $university->id, 'option_text' => 'Salah', 'is_correct' => false, 'order_index' => 1]);

    app(TenantContext::class)->setUniversityId(null);

    return ['item' => $item, 'correctOptionId' => $correct->id, 'wrongOptionId' => $wrong->id];
}

test('a permitted lecturer can create a question bank item with options', function () {
    $university = University::factory()->create();
    actingAsUserWithUniversityPermissions($university, ['question_bank.create']);

    $response = $this->withHeader('X-University-ID', $university->id)
        ->postJson('/api/v1/question-bank', [
            'question_text' => 'Apa fungsi utama REST API?',
            'points' => 2,
            'options' => [
                ['option_text' => 'Menghubungkan aplikasi', 'is_correct' => true],
                ['option_text' => 'Menyimpan database', 'is_correct' => false],
            ],
        ])
        ->assertApiSuccess(201);

    expect($response->json('data.question_text'))->toBe('Apa fungsi utama REST API?');
    $this->assertDatabaseCount('question_bank_items', 1);
    $this->assertDatabaseCount('question_bank_item_options', 2);
});

test('creating a question bank item without permission is rejected', function () {
    $university = University::factory()->create();
    actingAsUserWithUniversityPermissions($university, []);

    $this->withHeader('X-University-ID', $university->id)
        ->postJson('/api/v1/question-bank', [
            'question_text' => 'Soal apa saja',
            'options' => [
                ['option_text' => 'A', 'is_correct' => true],
                ['option_text' => 'B', 'is_correct' => false],
            ],
        ])
        ->assertApiError(403);
});

test('a permitted lecturer can list question bank items', function () {
    $university = University::factory()->create();
    addQuestionBankItemFixture($university);
    addQuestionBankItemFixture($university);
    actingAsUserWithUniversityPermissions($university, ['question_bank.read']);

    $response = $this->withHeader('X-University-ID', $university->id)
        ->getJson('/api/v1/question-bank')
        ->assertApiSuccess();

    expect($response->json('meta.total'))->toBe(2);
});

test('question bank items carry a topic that can be filtered, listed, changed and cleared', function () {
    $university = University::factory()->create();
    actingAsUserWithUniversityPermissions($university, ['question_bank.read', 'question_bank.create', 'question_bank.update']);

    $create = fn (string $text, ?string $topic) => $this->withHeader('X-University-ID', $university->id)
        ->postJson('/api/v1/question-bank', [
            'question_text' => $text,
            'topic' => $topic,
            'options' => [
                ['option_text' => 'Benar', 'is_correct' => true],
                ['option_text' => 'Salah', 'is_correct' => false],
            ],
        ])
        ->assertApiSuccess(201);

    $sql = $create('Perintah untuk mengelompokkan data?', '  Database dan SQL  ');
    $create('Contoh penerapan IoT?', 'Internet of Things');
    $create('Soal tanpa kategori', '');

    expect($sql->json('data.topic'))->toBe('Database dan SQL');

    $filtered = $this->getJson('/api/v1/question-bank?filter[topic]='.urlencode('Database dan SQL'))->assertApiSuccess();
    $topics = $this->getJson('/api/v1/question-bank/topics')->assertApiSuccess();

    expect(array_column($filtered->json('data'), 'question_text'))->toBe(['Perintah untuk mengelompokkan data?'])
        ->and($topics->json('data'))->toBe(['Database dan SQL', 'Internet of Things']);

    $itemId = $sql->json('data.id');

    $this->putJson("/api/v1/question-bank/{$itemId}", ['topic' => 'Basis Data'])->assertApiSuccess();
    expect(QuestionBankItem::query()->withoutGlobalScopes()->whereKey($itemId)->value('topic'))->toBe('Basis Data');

    // Mengubah kolom lain tanpa mengirim topic tidak menghapus kategorinya.
    $this->putJson("/api/v1/question-bank/{$itemId}", ['points' => 3])->assertApiSuccess();
    expect(QuestionBankItem::query()->withoutGlobalScopes()->whereKey($itemId)->value('topic'))->toBe('Basis Data');

    $this->putJson("/api/v1/question-bank/{$itemId}", ['topic' => null])->assertApiSuccess();
    expect(QuestionBankItem::query()->withoutGlobalScopes()->whereKey($itemId)->value('topic'))->toBeNull();
});

test('a topic containing a comma is rejected because list filters split on commas', function () {
    $university = University::factory()->create();
    actingAsUserWithUniversityPermissions($university, ['question_bank.create']);

    $this->withHeader('X-University-ID', $university->id)
        ->postJson('/api/v1/question-bank', [
            'question_text' => 'Soal apa saja',
            'topic' => 'CRM, ERP',
            'options' => [
                ['option_text' => 'A', 'is_correct' => true],
                ['option_text' => 'B', 'is_correct' => false],
            ],
        ])
        ->assertStatus(422)
        ->assertJsonPath('errors.topic.0', 'Kategori tidak boleh mengandung koma.');
});

test('listing question bank topics requires the question bank read permission', function () {
    $university = University::factory()->create();
    actingAsUserWithUniversityPermissions($university, []);

    $this->withHeader('X-University-ID', $university->id)
        ->getJson('/api/v1/question-bank/topics')
        ->assertApiError(403);
});

test('applying question bank items to an exam copies them as exam questions with correct options preserved', function () {
    $university = University::factory()->create();
    $classSection = makeQuestionBankClassSectionFixture($university);
    $exam = Exam::factory()->create(['university_id' => $university->id, 'class_section_id' => $classSection->id]);

    $bankQuestion = addQuestionBankItemFixture($university);
    actingAsUserWithUniversityPermissions($university, ['exams.update']);

    $response = $this->withHeader('X-University-ID', $university->id)
        ->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
            'question_bank_item_ids' => [$bankQuestion['item']->id],
        ])
        ->assertApiSuccess();

    expect($response->json('data'))->toHaveCount(1);
    $this->assertDatabaseCount('exam_questions', 1);
    $this->assertDatabaseCount('exam_question_options', 2);

    $examQuestion = $exam->questions()->first();
    expect($examQuestion->question_bank_item_id)->toBe($bankQuestion['item']->id);
    expect($examQuestion->options()->where('is_correct', true)->count())->toBe(1);

    // The bank item's own options remain untouched — this was a copy, not a move.
    $this->assertDatabaseCount('question_bank_item_options', 2);
});

test('applying the same question bank item to an exam twice does not duplicate it', function () {
    $university = University::factory()->create();
    $classSection = makeQuestionBankClassSectionFixture($university);
    $exam = Exam::factory()->create(['university_id' => $university->id, 'class_section_id' => $classSection->id]);

    $bankQuestion = addQuestionBankItemFixture($university);
    actingAsUserWithUniversityPermissions($university, ['exams.update']);

    $this->withHeader('X-University-ID', $university->id)
        ->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
            'question_bank_item_ids' => [$bankQuestion['item']->id],
        ])
        ->assertApiSuccess();

    $second = $this->withHeader('X-University-ID', $university->id)
        ->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
            'question_bank_item_ids' => [$bankQuestion['item']->id],
        ])
        ->assertApiSuccess();

    expect($second->json('data'))->toHaveCount(0);
    $this->assertDatabaseCount('exam_questions', 1);
});

test('applying bank questions to a published exam is rejected', function () {
    $university = University::factory()->create();
    $classSection = makeQuestionBankClassSectionFixture($university);
    $exam = Exam::factory()->create([
        'university_id' => $university->id,
        'class_section_id' => $classSection->id,
        'is_published' => true,
    ]);

    $bankQuestion = addQuestionBankItemFixture($university);
    actingAsUserWithUniversityPermissions($university, ['exams.update']);

    $this->withHeader('X-University-ID', $university->id)
        ->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
            'question_bank_item_ids' => [$bankQuestion['item']->id],
        ])
        ->assertApiError(409);
});

test('editing a question bank item after applying it does not change the exam question already created', function () {
    $university = University::factory()->create();
    $classSection = makeQuestionBankClassSectionFixture($university);
    $exam = Exam::factory()->create(['university_id' => $university->id, 'class_section_id' => $classSection->id]);

    $bankQuestion = addQuestionBankItemFixture($university);
    actingAsUserWithUniversityPermissions($university, ['exams.update', 'question_bank.update']);

    $this->withHeader('X-University-ID', $university->id)
        ->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
            'question_bank_item_ids' => [$bankQuestion['item']->id],
        ])
        ->assertApiSuccess();

    $this->withHeader('X-University-ID', $university->id)
        ->putJson("/api/v1/question-bank/{$bankQuestion['item']->id}", [
            'question_text' => 'Teks soal sudah diubah',
        ])
        ->assertApiSuccess();

    $examQuestion = $exam->questions()->first();
    expect($examQuestion->question_text)->not->toBe('Teks soal sudah diubah');
});

test('question bank items created by a lecturer carry a verified answer key', function () {
    $university = University::factory()->create();
    actingAsUserWithUniversityPermissions($university, ['question_bank.create']);

    $response = $this->withHeader('X-University-ID', $university->id)
        ->postJson('/api/v1/question-bank', [
            'question_text' => 'Apa kepanjangan DBMS?',
            'options' => [
                ['option_text' => 'Database Management System', 'is_correct' => true],
                ['option_text' => 'Data Backup Management Service', 'is_correct' => false],
            ],
        ])
        ->assertApiSuccess(201);

    expect($response->json('data.answer_key_status'))->toBe('verified');
});

test('an item whose answer key awaits verification cannot be applied to an exam, not even alongside verified items', function () {
    $university = University::factory()->create();
    $classSection = makeQuestionBankClassSectionFixture($university);
    $exam = Exam::factory()->create(['university_id' => $university->id, 'class_section_id' => $classSection->id]);

    $verified = addQuestionBankItemFixture($university);
    $pending = addQuestionBankItemFixture($university);
    $pending['item']->update(['answer_key_status' => AnswerKeyStatus::PendingVerification]);
    actingAsUserWithUniversityPermissions($university, ['exams.update']);

    $response = $this->withHeader('X-University-ID', $university->id)
        ->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
            'question_bank_item_ids' => [$verified['item']->id, $pending['item']->id],
        ])
        ->assertApiError(409);

    expect($response->json('errors.code'))->toBe('ANSWER_KEY_UNVERIFIED')
        ->and($response->json('errors.question_bank_item_ids'))->toBe([$pending['item']->id]);
    $this->assertDatabaseCount('exam_questions', 0);
});

test('a lecturer verifies a pending answer key explicitly, after which the item can be applied, and can reopen it', function () {
    $university = University::factory()->create();
    $classSection = makeQuestionBankClassSectionFixture($university);
    $exam = Exam::factory()->create(['university_id' => $university->id, 'class_section_id' => $classSection->id]);

    $bankQuestion = addQuestionBankItemFixture($university);
    $bankQuestion['item']->update(['answer_key_status' => AnswerKeyStatus::PendingVerification]);
    actingAsUserWithUniversityPermissions($university, ['exams.update', 'question_bank.update']);
    $this->withHeader('X-University-ID', $university->id);

    // Menyimpan opsi saja (mis. memperbaiki typo) tidak memverifikasi kunci.
    $this->putJson("/api/v1/question-bank/{$bankQuestion['item']->id}", [
        'options' => [
            ['option_text' => 'Benar sekali', 'is_correct' => true],
            ['option_text' => 'Salah', 'is_correct' => false],
        ],
    ])->assertApiSuccess();
    expect($bankQuestion['item']->fresh()->answer_key_status)->toBe(AnswerKeyStatus::PendingVerification);

    $this->putJson("/api/v1/question-bank/{$bankQuestion['item']->id}", ['answer_key_verified' => 'ya'])->assertApiError(422);

    $verified = $this->putJson("/api/v1/question-bank/{$bankQuestion['item']->id}", ['answer_key_verified' => true])->assertApiSuccess();
    expect($verified->json('data.answer_key_status'))->toBe('verified');

    $this->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
        'question_bank_item_ids' => [$bankQuestion['item']->id],
    ])->assertApiSuccess();
    $this->assertDatabaseCount('exam_questions', 1);

    $reopened = $this->putJson("/api/v1/question-bank/{$bankQuestion['item']->id}", ['answer_key_verified' => false])->assertApiSuccess();
    expect($reopened->json('data.answer_key_status'))->toBe('pending_verification');
});

test('question bank items can be filtered by answer key status', function () {
    $university = University::factory()->create();
    $verified = addQuestionBankItemFixture($university);
    $pending = addQuestionBankItemFixture($university);
    $pending['item']->update(['answer_key_status' => AnswerKeyStatus::PendingVerification]);
    actingAsUserWithUniversityPermissions($university, ['question_bank.read']);

    $response = $this->withHeader('X-University-ID', $university->id)
        ->getJson('/api/v1/question-bank?filter[answer_key_status]=pending_verification')
        ->assertApiSuccess();

    expect(array_column($response->json('data'), 'id'))->toBe([$pending['item']->id])
        ->and($response->json('data.0.answer_key_status'))->toBe('pending_verification')
        ->and($verified['item']->fresh()->answer_key_status)->toBe(AnswerKeyStatus::Verified);
});
