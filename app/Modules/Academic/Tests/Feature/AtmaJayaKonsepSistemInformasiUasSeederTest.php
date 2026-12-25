<?php

use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Support\Facades\Storage;
use Modules\Academic\Database\Seeders\AtmaJayaKonsepSistemInformasiSeeder as KsiStudentSeeder;
use Modules\Academic\Database\Seeders\AtmaJayaKonsepSistemInformasiUasSeeder as UasSeeder;
use Modules\Academic\Enums\AnswerKeyStatus;
use Modules\Academic\Models\ClassSection;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\Exam;
use Modules\Academic\Models\ExamQuestion;
use Modules\Academic\Models\ExamQuestionOption;
use Modules\Academic\Models\QuestionBankItem;
use Modules\Academic\Models\QuestionBankItemOption;
use Modules\Academic\Services\QuestionBankService;
use Modules\Tenancy\Models\University;

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
});

/**
 * Kunci jawaban resmi soal 1–40 = opsi yang dicetak tebal di "Soal UAS Konsep Sistem Informasi-rev1.docx"
 * (tabel pembaruan kunci, 20 Des 2026); soal 1–20 juga sama dengan tabel "Kunci Jawaban" dokumen.
 * Sengaja ditulis ulang di sini, bukan dibaca dari seeder.
 */
const UAS_KSI_KEY = [
    1 => 'B', 2 => 'C', 3 => 'B', 4 => 'C', 5 => 'B', 6 => 'C', 7 => 'B', 8 => 'E', 9 => 'B', 10 => 'C',
    11 => 'B', 12 => 'C', 13 => 'B', 14 => 'A', 15 => 'C', 16 => 'C', 17 => 'B', 18 => 'D', 19 => 'B', 20 => 'C',
    21 => 'A', 22 => 'B', 23 => 'D', 24 => 'D', 25 => 'A', 26 => 'B', 27 => 'B', 28 => 'D', 29 => 'A', 30 => 'B',
    31 => 'C', 32 => 'B', 33 => 'A', 34 => 'A', 35 => 'C', 36 => 'C', 37 => 'A', 38 => 'B', 39 => 'A', 40 => 'A',
];

/** Opsi kelima soal tambahan yang baru ada di rev1 (soal 21–40) — daftar dari instruksi pembaruan dokumen. */
const UAS_KSI_ADDITIONAL_OPTION_E = [
    1 => 'Semua Benar', 2 => 'Semua Benar', 3 => 'Semua Benar', 4 => 'Rivalry Among Competitors', 5 => 'Semua Benar',
    6 => 'Layanan produksi sistem', 7 => 'Decision Making system', 8 => 'Generative AI', 9 => 'Regulation, Process, and Technology',
    10 => 'Machine', 11 => 'Semua Benar', 12 => 'Semua Benar', 13 => 'Transaction Processing Unit (TPU)',
    14 => 'Konsumen, Produden, dan Finance', 15 => 'Execution', 16 => 'Education Learning Center (ELC)',
    17 => 'Information Management System (IMS)', 18 => 'Semua Benar', 19 => 'Big Data Analysis', 20 => 'The Power of Substitution',
];

/** Pengelompokan materi: kategori => [nomor soal utama, nomor soal tambahan]. */
const UAS_KSI_TOPICS = [
    'Konsep Sistem Informasi' => [[1, 2], []],
    'Database dan SQL' => [[3, 4, 5, 6], [1, 2, 3]],
    'Business Process Analysis' => [[7], []],
    "Porter's Five Forces" => [[8, 9, 10], [4, 20]],
    'Office Automation System' => [[11, 12], [16]],
    'Customer Relationship Management' => [[13, 14, 15], [9, 13]],
    'Transaction Processing System' => [[16, 17, 18], [5, 6]],
    'Internet of Things' => [[19, 20], [10, 11, 12]],
    'Artificial Intelligence' => [[], [7, 8, 19]],
    'Supply Chain Management' => [[], [14, 15]],
    'Human Resource Information System' => [[], [17, 18]],
];

function uasKsiCourse(): Course
{
    $uaj = University::query()->where('code', 'UAJ')->firstOrFail();

    return Course::query()->withoutGlobalScopes()
        ->where('university_id', $uaj->id)->where('code', UasSeeder::COURSE_CODE)->firstOrFail();
}

/** @return array<int, string> teks 40 soal dalam urutan dokumen: utama 1–20 lalu tambahan 1–20 */
function uasKsiAllTexts(): array
{
    return [...array_column(UasSeeder::QUESTIONS, 'text'), ...array_column(UasSeeder::ADDITIONAL_QUESTIONS, 'text')];
}

/** Kunci resmi satu soal; soal tambahan nomor n = soal 20 + n. */
function uasKsiKey(string $section, int $number): string
{
    return UAS_KSI_KEY[$section === UasSeeder::SECTION_MAIN ? $number : 20 + $number];
}

function uasKsiItem(string $section, int $number): QuestionBankItem
{
    return QuestionBankItem::query()->withoutGlobalScopes()->where('source_key', UasSeeder::sourceKey($section, $number))->sole();
}

/** @return array<int, string> teks opsi berurutan */
function uasKsiOptionTexts(QuestionBankItem $item): array
{
    return QuestionBankItemOption::query()->withoutGlobalScopes()
        ->where('question_bank_item_id', $item->id)->orderBy('order_index')->pluck('option_text')->all();
}

/** Huruf opsi yang ditandai benar, mis. ['B']. */
function uasKsiCorrectLetters(QuestionBankItem $item): array
{
    return QuestionBankItemOption::query()->withoutGlobalScopes()
        ->where('question_bank_item_id', $item->id)->where('is_correct', true)->orderBy('order_index')
        ->pluck('order_index')->map(fn (int $index) => UasSeeder::OPTION_LETTERS[$index])->all();
}

/**
 * Huruf kunci dari opsi di respons API (menurut order_index); tepat satu opsi yang benar.
 *
 * @param  array<int, array{is_correct: bool, order_index: int}>  $options
 */
function uasKsiKeyFromApiOptions(array $options): string
{
    $correct = array_values(array_filter($options, fn (array $option) => $option['is_correct'] === true));

    expect($correct)->toHaveCount(1);

    return UasSeeder::OPTION_LETTERS[$correct[0]['order_index']];
}

/** Seluruh isi bank soal mata kuliah: id soal => [updated_at, id opsi] — untuk membuktikan run ulang tidak menulis apa pun. */
function uasKsiBankFingerprint(Course $course): array
{
    return QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->orderBy('id')->get()
        ->mapWithKeys(fn (QuestionBankItem $item) => [$item->id => [
            $item->updated_at->toIso8601String(),
            QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $item->id)->orderBy('id')->pluck('id')->all(),
        ]])->all();
}

test('source data has 40 questions with five options each and the bold-marked key of rev1.docx for every one of them', function (): void {
    expect(array_keys(UasSeeder::QUESTIONS))->toBe(range(1, 20))
        ->and(array_keys(UasSeeder::ADDITIONAL_QUESTIONS))->toBe(range(1, 20))
        ->and(array_unique(uasKsiAllTexts()))->toHaveCount(40)
        ->and(array_combine(range(1, 40), [
            ...array_column(UasSeeder::QUESTIONS, 'answer'),
            ...array_column(UasSeeder::ADDITIONAL_QUESTIONS, 'answer'),
        ]))->toBe(UAS_KSI_KEY)
        ->and(array_map(fn (array $question) => $question['options'][4], UasSeeder::ADDITIONAL_QUESTIONS))->toBe(UAS_KSI_ADDITIONAL_OPTION_E);

    $optionCount = 0;

    foreach ([...UasSeeder::QUESTIONS, ...UasSeeder::ADDITIONAL_QUESTIONS] as $question) {
        expect($question['options'])->toHaveCount(5)
            ->and(array_unique($question['options']))->toHaveCount(5);
        $optionCount += count($question['options']);
    }

    expect($optionCount)->toBe(200);

    foreach (UAS_KSI_TOPICS as $topic => [$main, $additional]) {
        foreach ($main as $number) {
            expect(UasSeeder::QUESTIONS[$number]['topic'])->toBe($topic);
        }

        foreach ($additional as $number) {
            expect(UasSeeder::ADDITIONAL_QUESTIONS[$number]['topic'])->toBe($topic);
        }
    }

    $all = json_encode([UasSeeder::QUESTIONS, UasSeeder::ADDITIONAL_QUESTIONS], JSON_UNESCAPED_UNICODE);

    // Istilah teknis tetap seperti di dokumen (tidak diterjemahkan), termasuk ejaan
    // yang keliru — perbaikannya keputusan dosen, bukan seeder.
    foreach (['Database Management System (DBMS)', 'Primary Key', 'GROUP BY', 'CRM', 'TPS', 'Internet of Things (IoT)', "Porter's Five Forces", '....',
        'Meningatkan Pendapatan', 'memdapatkan', 'E-Procurement dab Supply Chain', 'Thread of Substitutes', 'Threat of New Entrans', 'Rekturtmen',
        'Konsumen, Produden, dan Finance', '(SCM) multi-vendor adalah'] as $term) {
        expect($all)->toContain($term);
    }

    // rev1 memperbaiki "sistemda" pada soal tambahan 6.
    expect(UasSeeder::ADDITIONAL_QUESTIONS[6]['options'][3])->toBe('Mengubah sistem database')
        ->and($all)->not->toContain('sistemda');

    // Hanya tata letak yang dirapikan: tanpa zero-width space, spasi ganda, atau spasi di ujung.
    foreach ([...uasKsiAllTexts(), ...array_merge(...array_column([...UasSeeder::QUESTIONS, ...UasSeeder::ADDITIONAL_QUESTIONS], 'options'))] as $text) {
        expect($text)->not->toContain("\u{200B}")
            ->and($text)->not->toContain('  ')
            ->and($text)->toBe(trim($text));
    }

    // Soal tambahan 10 terpecah tiga baris di dokumen — tersimpan utuh sebagai satu kalimat.
    expect(UasSeeder::ADDITIONAL_QUESTIONS[10]['text'])
        ->toBe('Jaringan benda fisik yang dilengkapi sensor, perangkat lunak, dan konektivitas, sehingga dapat mengumpulkan dan bertukar data lewat internet adalah');
});

test('DatabaseSeeder imports all 40 UAS questions with 200 options into the SFT 101 Bank Soal exactly once, each with its verified bold-marked key', function (): void {
    $this->seed(DatabaseSeeder::class);

    $course = uasKsiCourse();
    $items = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->get()->keyBy('question_text');

    expect($course->name)->toBe('Konsep Sistem Informasi')
        ->and($items)->toHaveCount(40)
        ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $items->pluck('id'))->count())->toBe(200)
        ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $items->pluck('id'))->where('is_correct', true)->count())->toBe(40);

    foreach ([UasSeeder::SECTION_MAIN => UasSeeder::QUESTIONS, UasSeeder::SECTION_ADDITIONAL => UasSeeder::ADDITIONAL_QUESTIONS] as $section => $questions) {
        foreach ($questions as $number => $question) {
            $item = $items->get($question['text']);

            expect($item)->not->toBeNull("Soal {$section} {$number} tidak ada di Bank Soal")
                ->and($item->university_id)->toBe($course->university_id)
                ->and($item->source_key)->toBe(UasSeeder::sourceKey($section, $number))
                ->and($item->topic)->toBe($question['topic'])
                ->and($item->answer_key_status)->toBe(AnswerKeyStatus::Verified)
                ->and((float) $item->points)->toBe(5.0)
                ->and(uasKsiOptionTexts($item))->toBe($question['options'])
                ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $item->id)->orderBy('order_index')->pluck('order_index')->all())->toBe([0, 1, 2, 3, 4])
                ->and(uasKsiCorrectLetters($item))->toBe([uasKsiKey($section, $number)]);
        }
    }

    // Diulang: tidak ada duplikasi dan tidak ada penulisan; soal bank mata kuliah lain tidak tersentuh.
    $otherItemIds = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', '!=', $course->id)->pluck('id')->sort()->values()->all();
    $before = [QuestionBankItem::query()->withoutGlobalScopes()->count(), QuestionBankItemOption::query()->withoutGlobalScopes()->count()];
    $fingerprint = uasKsiBankFingerprint($course);

    expect($otherItemIds)->not->toBeEmpty();

    $this->travel(5)->minutes();
    (new UasSeeder)->run();
    $this->seed(DatabaseSeeder::class);

    expect([QuestionBankItem::query()->withoutGlobalScopes()->count(), QuestionBankItemOption::query()->withoutGlobalScopes()->count()])->toBe($before)
        ->and(uasKsiBankFingerprint($course))->toBe($fingerprint)
        ->and(QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', '!=', $course->id)->pluck('id')->sort()->values()->all())->toBe($otherItemIds);
});

test('syncing the production state (20 questions from the first seeder, already used in an exam) adopts them, adds the 20 additional ones and leaves the exam untouched', function (): void {
    $this->seed(DatabaseSeeder::class);

    // Keadaan produksi: 20 soal utama tanpa source_key (seeder pertama mencarinya per
    // teks), soal tambahan belum ada. Soal 5 sudah diberi kategori/poin lain oleh dosen
    // dan kuncinya bergeser dari kunci resmi.
    $course = uasKsiCourse();
    $additionalIds = QuestionBankItem::query()->withoutGlobalScopes()->where('source_key', 'like', 'uas-ksi/tambahan/%')->pluck('id');
    QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $additionalIds)->delete();
    QuestionBankItem::query()->withoutGlobalScopes()->whereIn('id', $additionalIds)->delete();
    QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->toBase()->update(['source_key' => null]);

    $drifted = QuestionBankItem::query()->withoutGlobalScopes()->where('question_text', UasSeeder::QUESTIONS[5]['text'])->sole();
    $drifted->forceFill(['topic' => 'Basis Data', 'points' => 10])->save();
    QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $drifted->id)->update(['is_correct' => false]);
    QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $drifted->id)->where('order_index', 0)->update(['is_correct' => true]);

    $untouched = QuestionBankItem::query()->withoutGlobalScopes()->where('question_text', UasSeeder::QUESTIONS[1]['text'])->sole();
    $untouched->forceFill(['updated_at' => now()->subDays(8)])->save();
    $untouchedUpdatedAt = $untouched->fresh()->updated_at->toIso8601String();
    $mainIds = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->pluck('id')->sort()->values()->all();

    // Ujian yang sudah berlangsung dari ke-20 soal itu.
    $section = ClassSection::query()->withoutGlobalScopes()->where('class_code', KsiStudentSeeder::CLASS_CODE)->sole();
    $exam = Exam::factory()->create(['university_id' => $course->university_id, 'class_section_id' => $section->id]);
    app(TenantContext::class)->setUniversityId($course->university_id);
    app(QuestionBankService::class)->applyToExam($exam, $mainIds);
    $exam->update(['is_published' => true, 'published_at' => now()]);

    $examSnapshot = fn () => [
        ExamQuestion::query()->withoutGlobalScopes()->where('exam_id', $exam->id)->orderBy('order_index')
            ->get(['id', 'question_bank_item_id', 'question_text', 'points'])->toArray(),
        ExamQuestionOption::query()->withoutGlobalScopes()
            ->whereIn('exam_question_id', ExamQuestion::query()->withoutGlobalScopes()->where('exam_id', $exam->id)->pluck('id'))
            ->orderBy('exam_question_id')->orderBy('order_index')->get(['id', 'option_text', 'is_correct', 'order_index'])->toArray(),
    ];
    $before = $examSnapshot();

    expect($mainIds)->toHaveCount(20)
        ->and($before[0])->toHaveCount(20);

    $this->travel(5)->minutes();
    (new UasSeeder)->run();

    $items = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->get();
    $drifted->refresh();

    expect($items)->toHaveCount(40)
        ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $items->pluck('id'))->count())->toBe(200)
        ->and($items->whereIn('id', $mainIds)->pluck('source_key')->sort()->values()->all())
        ->toBe(array_map(fn (int $n) => UasSeeder::sourceKey(UasSeeder::SECTION_MAIN, $n), range(1, 20)))
        ->and($items->every(fn (QuestionBankItem $item) => $item->answer_key_status === AnswerKeyStatus::Verified))->toBeTrue()
        ->and(collect(range(1, 20))->map(fn (int $n) => uasKsiCorrectLetters(uasKsiItem(UasSeeder::SECTION_ADDITIONAL, $n))[0])->all())
        ->toBe(array_slice(UAS_KSI_KEY, 20))
        // Kunci resmi dipulihkan; kategori dan poin pilihan dosen tetap.
        ->and(uasKsiCorrectLetters($drifted))->toBe(['B'])
        ->and($drifted->topic)->toBe('Basis Data')
        ->and((float) $drifted->points)->toBe(10.0)
        // Soal yang sudah sama dengan dokumen hanya diberi source_key — updated_at tidak bergerak.
        ->and($untouched->fresh()->updated_at->toIso8601String())->toBe($untouchedUpdatedAt)
        // Ujian dan riwayat pemakaiannya tidak berubah.
        ->and($examSnapshot())->toBe($before)
        ->and(ExamQuestion::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $mainIds)->count())->toBe(20);
});

test('syncing the import of the previous seeder version (additional questions awaiting key verification) verifies the bold-marked keys without rewriting the questions', function (): void {
    $this->seed(DatabaseSeeder::class);

    // Keadaan produksi setelah seeder versi sebelumnya (20 Des 2026): ke-40 soal sudah
    // ada, soal tambahan berstatus perlu verifikasi. Di salah satunya dosen sempat
    // memindahkan kunci ke C.
    $course = uasKsiCourse();
    $additional = collect(range(1, 20))->mapWithKeys(fn (int $n) => [$n => uasKsiItem(UasSeeder::SECTION_ADDITIONAL, $n)]);
    QuestionBankItem::query()->withoutGlobalScopes()->whereIn('id', $additional->pluck('id'))->toBase()
        ->update(['answer_key_status' => AnswerKeyStatus::PendingVerification->value]);
    QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $additional[6]->id)->update(['is_correct' => false]);
    QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $additional[6]->id)->where('order_index', 2)->update(['is_correct' => true]);

    $itemIds = QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->orderBy('id')->pluck('id')->all();
    $optionIds = QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $itemIds)->orderBy('id')->pluck('id')->all();

    $this->travel(5)->minutes();
    (new UasSeeder)->run();

    // Hanya status (dan kunci yang bergeser) yang berubah: soal dan opsinya tetap baris yang sama.
    expect(QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->orderBy('id')->pluck('id')->all())->toBe($itemIds)
        ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $itemIds)->orderBy('id')->pluck('id')->all())->toBe($optionIds);

    foreach (UasSeeder::ADDITIONAL_QUESTIONS as $number => $question) {
        $item = $additional[$number]->fresh();

        expect($item->answer_key_status)->toBe(AnswerKeyStatus::Verified)
            ->and(uasKsiOptionTexts($item))->toBe($question['options'])
            ->and(uasKsiCorrectLetters($item))->toBe([UAS_KSI_KEY[20 + $number]]);
    }

    expect(uasKsiCorrectLetters($additional[6]))->toBe(['B']);

    $fingerprint = uasKsiBankFingerprint($course);
    $this->travel(5)->minutes();
    (new UasSeeder)->run();

    expect(uasKsiBankFingerprint($course))->toBe($fingerprint);
});

test('syncing an earlier import of the additional questions (four options, from the previous document) replaces their options in place with the bold-marked key', function (): void {
    $this->seed(DatabaseSeeder::class);

    // Keadaan setelah impor dokumen sebelumnya: soal tambahan hanya 4 opsi dan soal 6
    // masih "sistemda".
    $additional = collect(range(1, 20))->mapWithKeys(fn (int $n) => [$n => uasKsiItem(UasSeeder::SECTION_ADDITIONAL, $n)]);
    QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $additional->pluck('id'))->where('order_index', 4)->delete();
    QuestionBankItemOption::query()->withoutGlobalScopes()->where('question_bank_item_id', $additional[6]->id)->where('order_index', 3)
        ->update(['option_text' => 'Mengubah sistemda database']);

    expect(QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $additional->pluck('id'))->count())->toBe(80);

    (new UasSeeder)->run();

    expect(QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', uasKsiCourse()->id)->count())->toBe(40)
        ->and(QuestionBankItemOption::query()->withoutGlobalScopes()->whereIn('question_bank_item_id', $additional->pluck('id'))->count())->toBe(100);

    foreach (UasSeeder::ADDITIONAL_QUESTIONS as $number => $question) {
        $item = $additional[$number]->fresh();

        expect($item->id)->toBe($additional[$number]->id)
            ->and(uasKsiOptionTexts($item))->toBe($question['options'])
            ->and(uasKsiCorrectLetters($item))->toBe([UAS_KSI_KEY[20 + $number]])
            ->and($item->answer_key_status)->toBe(AnswerKeyStatus::Verified);
    }
});

test('re-running the sync restores document content and the bold-marked keys, keeps lecturer metadata, and then writes nothing', function (): void {
    $this->seed(DatabaseSeeder::class);

    $course = uasKsiCourse();
    $main = uasKsiItem(UasSeeder::SECTION_MAIN, 3);
    $retyped = uasKsiItem(UasSeeder::SECTION_ADDITIONAL, 19);
    $rekeyed = uasKsiItem(UasSeeder::SECTION_ADDITIONAL, 6);

    // Seperti request dari halaman Bank Soal: tenant aktif = kampus soal itu.
    app(TenantContext::class)->setUniversityId($main->university_id);
    $service = app(QuestionBankService::class);
    $service->updateItem($main, [
        'question_text' => 'Teks soal diubah dosen',
        'topic' => 'Basis Data',
        'points' => 10,
        'options' => [
            ['option_text' => 'Field', 'is_correct' => false],
            ['option_text' => 'Record', 'is_correct' => true],
        ],
    ]);
    $service->updateItem($retyped, ['question_text' => str_replace('memdapatkan', 'mendapatkan', UasSeeder::ADDITIONAL_QUESTIONS[19]['text']), 'answer_key_verified' => false]);
    $service->updateItem($rekeyed, [
        'options' => array_map(fn (string $text, int $i) => ['option_text' => $text, 'is_correct' => $i === 2], UasSeeder::ADDITIONAL_QUESTIONS[6]['options'], range(0, 4)),
    ]);

    expect(uasKsiCorrectLetters($rekeyed))->toBe(['C']);

    (new UasSeeder)->run();

    $main->refresh();
    $retyped->refresh();
    $rekeyed->refresh();

    // Dokumen adalah sumber kebenaran: teks, opsi, dan kunci bold kembali seperti dokumen,
    // statusnya terverifikasi; kategori dan poin pilihan dosen tetap.
    expect($main->question_text)->toBe(UasSeeder::QUESTIONS[3]['text'])
        ->and(uasKsiOptionTexts($main))->toBe(UasSeeder::QUESTIONS[3]['options'])
        ->and(uasKsiCorrectLetters($main))->toBe(['B'])
        ->and($main->topic)->toBe('Basis Data')
        ->and((float) $main->points)->toBe(10.0)
        ->and($retyped->question_text)->toBe(UasSeeder::ADDITIONAL_QUESTIONS[19]['text'])
        ->and($retyped->answer_key_status)->toBe(AnswerKeyStatus::Verified)
        ->and(uasKsiCorrectLetters($retyped))->toBe([UAS_KSI_KEY[39]])
        ->and(uasKsiOptionTexts($rekeyed))->toBe(UasSeeder::ADDITIONAL_QUESTIONS[6]['options'])
        ->and(uasKsiCorrectLetters($rekeyed))->toBe([UAS_KSI_KEY[26]])
        ->and($rekeyed->answer_key_status)->toBe(AnswerKeyStatus::Verified)
        ->and(QuestionBankItem::query()->withoutGlobalScopes()->where('course_id', $course->id)->count())->toBe(40);

    $fingerprint = uasKsiBankFingerprint($course);
    $this->travel(5)->minutes();
    (new UasSeeder)->run();

    expect(uasKsiBankFingerprint($course))->toBe($fingerprint);
});

test('the lecturer manages the 40 questions in the dashboard, applies all of them to an exam with their keys, and a student takes the exam without ever seeing the key', function (): void {
    $this->seed(DatabaseSeeder::class);

    $course = uasKsiCourse();
    $uaj = University::query()->whereKey($course->university_id)->sole();
    $dosen = User::query()->where('email', KsiStudentSeeder::LECTURER_EMAIL)->firstOrFail();

    // Daftar Bank Soal dosen: filter mata kuliah, urut utama 1–20 lalu tambahan 1–20, kunci terlihat.
    $list = $this->actingAs($dosen)->withHeader('X-University-ID', $uaj->id)
        ->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id)
        ->assertApiSuccess();

    expect(array_column($list->json('data'), 'question_text'))->toBe(uasKsiAllTexts())
        ->and($list->json('data.0.course_code'))->toBe('SFT 101')
        ->and($list->json('data.0.topic'))->toBe('Konsep Sistem Informasi')
        ->and(collect($list->json('data.0.options'))->firstWhere('is_correct', true)['option_text'])->toBe(UasSeeder::QUESTIONS[1]['options'][1])
        ->and(array_count_values(array_column($list->json('data'), 'answer_key_status')))->toBe(['verified' => 40])
        ->and(array_map(fn (array $item) => count($item['options']), $list->json('data')))->toBe(array_fill(0, 40, 5))
        // Kunci yang tampil di Bank Soal (huruf menurut urutan opsi) = tabel kunci soal 1–40.
        ->and(array_combine(range(1, 40), array_map(fn (array $item) => uasKsiKeyFromApiOptions($item['options']), $list->json('data'))))
        ->toBe(UAS_KSI_KEY);

    $byTopic = $this->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id.'&filter[topic]='.urlencode('Database dan SQL'))
        ->assertApiSuccess();
    $bySearch = $this->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id.'&search='.urlencode("Porter's Five Forces"))
        ->assertApiSuccess();
    $pending = $this->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id.'&filter[answer_key_status]=pending_verification')
        ->assertApiSuccess();
    $verified = $this->getJson('/api/v1/question-bank?per_page=50&filter[course_id]='.$course->id.'&filter[answer_key_status]=verified')
        ->assertApiSuccess();
    $topics = $this->getJson('/api/v1/question-bank/topics?course_id='.$course->id)->assertApiSuccess();

    expect(array_column($byTopic->json('data'), 'question_text'))->toBe([
        ...array_map(fn (int $n) => UasSeeder::QUESTIONS[$n]['text'], [3, 4, 5, 6]),
        ...array_map(fn (int $n) => UasSeeder::ADDITIONAL_QUESTIONS[$n]['text'], [1, 2, 3]),
    ])
        ->and(array_column($bySearch->json('data'), 'question_text'))->toBe([
            UasSeeder::QUESTIONS[8]['text'], UasSeeder::QUESTIONS[10]['text'], UasSeeder::ADDITIONAL_QUESTIONS[4]['text'],
        ])
        ->and($pending->json('data'))->toBe([])
        ->and(array_column($verified->json('data'), 'question_text'))->toBe(uasKsiAllTexts())
        ->and($topics->json('data'))->toBe(collect(array_keys(UAS_KSI_TOPICS))->sort()->values()->all());

    // Dosen pengampu kelas SFT 101 menyusun ujian dari bank soal: ke-40 soal sekaligus.
    $section = ClassSection::query()->withoutGlobalScopes()->where('class_code', KsiStudentSeeder::CLASS_CODE)->sole();
    $exam = Exam::factory()->create([
        'university_id' => $uaj->id,
        'class_section_id' => $section->id,
        'title' => 'UAS Konsep Sistem Informasi',
        'questions_per_participant' => 40,
        'show_result_after_submission' => true,
    ]);

    $applied = $this->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", [
        'question_bank_item_ids' => array_column($list->json('data'), 'id'),
    ])->assertApiSuccess();

    // Salinan soal di ujian membawa kunci yang sama.
    $examKeys = collect($applied->json('data'))->mapWithKeys(fn (array $question) => [
        $question['question_bank_item_id'] => uasKsiKeyFromApiOptions($question['options']),
    ]);

    expect($applied->json('data'))->toHaveCount(40)
        ->and(array_combine(range(1, 40), array_map(fn (string $id) => $examKeys[$id], array_column($list->json('data'), 'id'))))->toBe(UAS_KSI_KEY);

    $exam->update(['is_published' => true, 'published_at' => now()]);

    // Mahasiswa peserta kelas: tidak bisa membuka Bank Soal sama sekali.
    $student = User::query()->where('email', '12026005625@student.atmajaya.com')->firstOrFail();
    $this->actingAs($student);

    $firstItemId = $list->json('data.0.id');
    $this->getJson('/api/v1/question-bank')->assertStatus(403);
    $this->getJson('/api/v1/question-bank/topics')->assertStatus(403);
    $this->getJson("/api/v1/question-bank/{$firstItemId}")->assertStatus(403);

    // Mengerjakan ujian: 40 soal x 5 opsi, tanpa kunci jawaban di respons.
    $start = $this->postJson("/api/v1/student/exams/{$exam->id}/start")->assertApiSuccess();

    expect($start->json('data.questions'))->toHaveCount(40)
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

test('editing an imported question in the Bank Soal keeps its answer key, and the question is applied to an exam with that key', function (): void {
    $this->seed(DatabaseSeeder::class);

    $course = uasKsiCourse();
    $dosen = User::query()->where('email', KsiStudentSeeder::LECTURER_EMAIL)->firstOrFail();
    $item = uasKsiItem(UasSeeder::SECTION_ADDITIONAL, 15);
    $section = ClassSection::query()->withoutGlobalScopes()->where('class_code', KsiStudentSeeder::CLASS_CODE)->sole();
    $exam = Exam::factory()->create(['university_id' => $course->university_id, 'class_section_id' => $section->id]);

    $this->actingAs($dosen)->withHeader('X-University-ID', $course->university_id);

    // Detail/preview soal untuk dosen: 5 opsi berurutan, kunci "C. Procurement", terverifikasi.
    $show = $this->getJson("/api/v1/question-bank/{$item->id}")->assertApiSuccess();

    expect($show->json('data.answer_key_status'))->toBe('verified')
        ->and(array_column($show->json('data.options'), 'option_text'))->toBe(UasSeeder::ADDITIONAL_QUESTIONS[15]['options'])
        ->and(uasKsiKeyFromApiOptions($show->json('data.options')))->toBe('C')
        ->and(collect($show->json('data.options'))->firstWhere('is_correct', true)['option_text'])->toBe('Procurement');

    // Mengubah kategori saja: kunci dan status tidak berubah.
    $this->putJson("/api/v1/question-bank/{$item->id}", ['topic' => 'Supply Chain Management'])->assertApiSuccess();

    // Menyimpan form edit apa adanya (teks, kategori, poin, opsi + kunci yang tampil).
    $saved = $this->putJson("/api/v1/question-bank/{$item->id}", [
        'question_text' => $show->json('data.question_text'),
        'topic' => $show->json('data.topic'),
        'points' => $show->json('data.points'),
        'options' => array_map(fn (array $option) => ['option_text' => $option['option_text'], 'is_correct' => $option['is_correct']], $show->json('data.options')),
    ])->assertApiSuccess();

    expect($saved->json('data.answer_key_status'))->toBe('verified')
        ->and($saved->json('data.options'))->toHaveCount(5)
        ->and(uasKsiKeyFromApiOptions($saved->json('data.options')))->toBe('C')
        ->and(uasKsiCorrectLetters($item))->toBe(['C']);

    $applied = $this->postJson("/api/v1/exams/{$exam->id}/questions/apply-bank", ['question_bank_item_ids' => [$item->id]])
        ->assertApiSuccess();

    expect($applied->json('data'))->toHaveCount(1)
        ->and(array_column($applied->json('data.0.options'), 'option_text'))->toBe(UasSeeder::ADDITIONAL_QUESTIONS[15]['options'])
        ->and(uasKsiKeyFromApiOptions($applied->json('data.0.options')))->toBe('C');
});
