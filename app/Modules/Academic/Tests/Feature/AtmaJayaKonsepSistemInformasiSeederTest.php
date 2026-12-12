<?php

use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Support\Facades\Storage;
use Modules\Academic\Database\Seeders\AtmaJayaKonsepSistemInformasiSeeder as KsiSeeder;
use Modules\Academic\Database\Seeders\AtmaJayaSistemInformasiStudentSeeder as SiSeeder;
use Modules\Academic\Enums\KrsItemStatus;
use Modules\Academic\Models\ClassSection;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\KrsItem;
use Modules\Academic\Models\Lecturer;
use Modules\Academic\Models\Student;
use Modules\Academic\Models\StudyProgram;
use Modules\Academic\Support\ClassSectionAccess;
use Modules\Tenancy\Enums\MembershipStatus;
use Modules\Tenancy\Models\University;
use Modules\Tenancy\Models\UserUniversity;

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
});

/** @return array<string, int> */
function ksiSeederRowCounts(): array
{
    return [
        'class_sections' => ClassSection::query()->withoutGlobalScopes()->count(),
        'students' => Student::query()->withoutGlobalScopes()->count(),
        'krs_items' => KrsItem::query()->withoutGlobalScopes()->count(),
        'users' => User::query()->count(),
    ];
}

test('roster contains exactly 40 unique NIMs', function (): void {
    $nims = array_column(KsiSeeder::ROSTER, 'nim');

    expect(KsiSeeder::ROSTER)->toHaveCount(40)
        ->and(array_unique($nims))->toHaveCount(40)
        ->and(array_filter($nims, fn (string $nim) => preg_match('/^12026\d{6}$/', $nim) !== 1))->toBeEmpty();
});

test('DatabaseSeeder enrolls every SFT 101 student in a kelas taught by dosen@atmajaya.com and is idempotent', function (): void {
    $this->seed(DatabaseSeeder::class);

    $uaj = University::query()->where('code', 'UAJ')->firstOrFail();
    $program = StudyProgram::query()->withoutGlobalScopes()
        ->where('university_id', $uaj->id)->where('code', SiSeeder::STUDY_PROGRAM_CODE)->firstOrFail();

    $section = ClassSection::query()->withoutGlobalScopes()
        ->where('university_id', $uaj->id)->where('class_code', KsiSeeder::CLASS_CODE)->sole();
    $course = Course::query()->withoutGlobalScopes()->findOrFail($section->course_id);

    expect($course->code)->toBe('SFT 101')
        ->and($course->name)->toBe('Konsep Sistem Informasi')
        ->and($section->study_program_id)->toBe($program->id)
        ->and($section->academicTerm()->withoutGlobalScopes()->value('is_current'))->toBeTrue();

    // Dosen pengampu = data dosen milik akun dosen@atmajaya.com, dan akun itu
    // memang dikenali sebagai pengampu kelas ini.
    $dosen = User::query()->where('email', KsiSeeder::LECTURER_EMAIL)->firstOrFail();
    app(TenantContext::class)->setUniversityId($uaj->id);
    $lecturer = Lecturer::query()->findOrFail($section->lecturer_id);

    expect($lecturer->university_id)->toBe($uaj->id)
        ->and(app(ClassSectionAccess::class)->teaches($dosen, $section))->toBeTrue();

    $students = Student::query()->withoutGlobalScopes()->where('university_id', $uaj->id)
        ->whereIn('nim', array_column(KsiSeeder::ROSTER, 'nim'))->with('user')->get()->keyBy('nim');

    expect($students)->toHaveCount(40);

    foreach (KsiSeeder::ROSTER as $entry) {
        $student = $students[$entry['nim']];

        expect($student->name)->toBe($entry['name'])
            ->and($student->study_program_id)->toBe($program->id)
            ->and($student->admission_year)->toBe(2026)
            ->and($student->email)->toBe("{$entry['nim']}@student.atmajaya.com")
            ->and($student->user?->email)->toBe($student->email)
            ->and(UserUniversity::query()->where('user_id', $student->user_id)->where('university_id', $uaj->id)
                ->where('status', MembershipStatus::Active)->exists())->toBeTrue();
    }

    $krs = KrsItem::query()->withoutGlobalScopes()->where('class_section_id', $section->id)->get();

    expect($krs)->toHaveCount(40)
        ->and($krs->pluck('student_id')->sort()->values()->all())->toBe($students->pluck('id')->sort()->values()->all())
        ->and($krs->every(fn (KrsItem $item) => $item->status === KrsItemStatus::Enrolled
            && $item->academic_term_id === $section->academic_term_id))->toBeTrue();

    // Kelas TI01 mata kuliah yang sama tetap ada di sampingnya.
    expect(ClassSection::query()->withoutGlobalScopes()->where('course_id', $course->id)->pluck('class_code')->sort()->values()->all())
        ->toBe(['SFT 101', 'TI01']);

    $before = ksiSeederRowCounts();
    $this->seed(DatabaseSeeder::class);

    expect(ksiSeederRowCounts())->toBe($before)
        ->and(ClassSection::query()->withoutGlobalScopes()->whereKey($section->id)->value('lecturer_id'))->toBe($lecturer->id);
});

test('re-running the seeder keeps a lecturer reassigned through the app', function (): void {
    $this->seed(DatabaseSeeder::class);

    $section = ClassSection::query()->withoutGlobalScopes()->where('class_code', KsiSeeder::CLASS_CODE)->sole();
    $other = Lecturer::query()->withoutGlobalScopes()
        ->where('university_id', $section->university_id)->whereKeyNot($section->lecturer_id)->firstOrFail();

    $section->update(['lecturer_id' => $other->id]);

    (new KsiSeeder)->run();

    expect($section->refresh()->lecturer_id)->toBe($other->id);
});
