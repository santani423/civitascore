<?php

namespace Modules\Academic\Database\Seeders;

use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Seeder;
use Modules\Academic\Enums\KrsItemStatus;
use Modules\Academic\Enums\StudentStatus;
use Modules\Academic\Models\AcademicTerm;
use Modules\Academic\Models\ClassSection;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\KrsItem;
use Modules\Academic\Models\Lecturer;
use Modules\Academic\Models\Student;
use Modules\Academic\Models\StudyProgram;
use Modules\Academic\Support\LecturerIdentity;
use Modules\Tenancy\Models\University;
use RuntimeException;

/**
 * Roster nyata mahasiswa Universitas Katolik Indonesia Atma Jaya (kode UAJ)
 * peserta mata kuliah SFT 101 Concept of Information System (Konsep Sistem
 * Informasi), kelas "SFT 101", diampu akun dosen@atmajaya.com. NIM/nama
 * disimpan persis seperti sumber (tanpa Str::title, tanpa tanggal lahir);
 * Campus ID dari sumber tidak disimpan karena tabel students tidak punya
 * kolomnya. admission_year dibaca dari segmen tahun NIM ("12026005625" ->
 * 2026), sama seperti AtmaJayaSistemInformasiStudentSeeder.
 *
 * Mahasiswa masuk prodi Sistem Informasi (SFT 101 mata kuliah SI). Mata
 * kuliah SFT 101 sudah dibuat AtmaJayaStudentSeeder; kelasnya class_section
 * terpisah milik prodi SI dengan class_code "SFT 101" pada semester aktif,
 * berdampingan dengan kelas TI01 untuk mata kuliah yang sama.
 *
 * Harus dijalankan setelah LecturerUserAccountSeeder (lihat
 * DatabaseSeeder): dosen pengampu dicari lewat LecturerIdentity dari akun
 * dosen@atmajaya.com, jadi akun itu harus sudah tertaut ke data dosen.
 * Akun login mahasiswa (email NIM@student.atmajaya.com) dibuat di sini
 * lewat StudentUserAccountSeeder::linkStudents(), karena run() seeder itu
 * sudah lewat pada urutan DatabaseSeeder.
 *
 * Idempotent dan tidak menimpa data: Student per (university_id, nim),
 * ClassSection per (university_id, course_id, academic_term_id,
 * class_code), KrsItem per (student_id, class_section_id) memakai
 * firstOrCreate. Dosen pengampu hanya diisi bila kelas belum punya dosen,
 * jadi penggantian dosen lewat aplikasi tidak dikembalikan.
 * Jalankan terpisah:
 * php artisan db:seed --class="Modules\\Academic\\Database\\Seeders\\AtmaJayaKonsepSistemInformasiSeeder"
 */
class AtmaJayaKonsepSistemInformasiSeeder extends Seeder
{
    public const COURSE_CODE = 'SFT 101';

    public const CLASS_CODE = 'SFT 101';

    public const LECTURER_EMAIL = 'dosen@atmajaya.com';

    /** @var array<int, array{nim: string, name: string}> */
    public const ROSTER = [
        ['nim' => '12026005625', 'name' => 'AL ATHAR AHMADDIN DEEDAT'],
        ['nim' => '12026005613', 'name' => 'ALEKSANDER ALVIDIANUS DARUT'],
        ['nim' => '12026004154', 'name' => 'APRISA ELVA YANI BR GINTING'],
        ['nim' => '12026004540', 'name' => 'BRUCE CRYSTOPHEL CAREL ETA NHEU'],
        ['nim' => '12026005707', 'name' => 'CHRISTIAN KOPONG HODA'],
        ['nim' => '12026004550', 'name' => 'CONSTANCIA GOMES DA COSTA'],
        ['nim' => '12026004545', 'name' => 'DECÁNIA ABREU LINO'],
        ['nim' => '12026004166', 'name' => 'DHESYA QORY NNUL HAKIM'],
        ['nim' => '12026005729', 'name' => 'EMANUEL M.TEKEGE'],
        ['nim' => '12026002228', 'name' => 'EURO HUGO PERDANA'],
        ['nim' => '12026004755', 'name' => 'FAUSTINUS HENDRI'],
        ['nim' => '12026000731', 'name' => 'GABRIEL VINO DWIUNTORO'],
        ['nim' => '12026000507', 'name' => 'GERALDUS NATHAN DANISWARA'],
        ['nim' => '12026004543', 'name' => 'GEVANIO NORONHA GUSMAO GUTERRES'],
        ['nim' => '12026002716', 'name' => 'GLENN TIMOTHY PRASADI'],
        ['nim' => '12026001793', 'name' => 'GRANT TIMOTHY SEMBEL'],
        ['nim' => '12026003142', 'name' => 'INIGO PEDROZZA MORETTE SIMAMORA'],
        ['nim' => '12026000928', 'name' => 'JEREMIA BUMIARTHA WIDJAJA'],
        ['nim' => '12026000233', 'name' => 'JOVAN ADI ETHANAEL MARZUKI'],
        ['nim' => '12026003375', 'name' => 'JOVAN PUTRA PANDAWA'],
        ['nim' => '12026003117', 'name' => 'LAURENCIA PRINCESS CWA INKIRIWANG'],
        ['nim' => '12026005552', 'name' => 'M. FADILAL FAHREZA'],
        ['nim' => '12026005660', 'name' => 'MARIA CHLAUDYA APRILA YANI MIKEY'],
        ['nim' => '12026002587', 'name' => 'MARTIN HAPOSAN SIAGIAN'],
        ['nim' => '12026004548', 'name' => 'MELCIOR MANUNUT DA COSTA'],
        ['nim' => '12026004893', 'name' => 'MESSY APRILLIA VIOLETTA'],
        ['nim' => '12026000385', 'name' => 'MIKAEL BRATA KUSUMA'],
        ['nim' => '12026003467', 'name' => 'MUHAMMAD REMZY SHIHAB'],
        ['nim' => '12026005794', 'name' => 'NADIN AGUSTIN SIHOMBING'],
        ['nim' => '12026003618', 'name' => 'NICOLE ASTRELLA HERMANTO'],
        ['nim' => '12026001893', 'name' => 'OKTAVIANA RENATA SEINGO'],
        ['nim' => '12026004323', 'name' => 'ONIZIO FRANCISCA SOARES SARMENTO'],
        ['nim' => '12026003642', 'name' => 'RACHEL HADASSAH BWEFAR'],
        ['nim' => '12026005203', 'name' => 'RAFI FIRMANSYAH'],
        ['nim' => '12026005027', 'name' => 'RESTU NURBAHRI'],
        ['nim' => '12026004897', 'name' => 'SATH MAKARA'],
        ['nim' => '12026001287', 'name' => 'SHILO FRANSISKUS KAINAMA'],
        ['nim' => '12026000443', 'name' => 'STEVANUS FERDINAN'],
        ['nim' => '12026005857', 'name' => 'TENGKU BANYUBIRU ADINATHA'],
        ['nim' => '12026004650', 'name' => 'YOSUA WIDJAYA'],
    ];

    public function run(): void
    {
        $university = University::query()->where('code', 'UAJ')->firstOrFail();

        // Lecturer/Employee/ClassSection TenantScoped — konteks dipasang
        // supaya pencarian dosen & data tidak tersaring ke kampus lain.
        $context = app(TenantContext::class);
        $previousUniversityId = $context->universityId();
        $context->setUniversityId($university->id);

        try {
            $this->seed($university);
        } finally {
            $context->setUniversityId($previousUniversityId);
        }
    }

    private function seed(University $university): void
    {
        $lecturer = $this->lecturer();
        $studyProgram = AtmaJayaSistemInformasiStudentSeeder::studyProgram($university);
        $classSection = $this->seedClassSection($university, $studyProgram, $lecturer);

        $students = collect(self::ROSTER)->map(function (array $entry) use ($university, $studyProgram) {
            $admissionYear = (int) substr($entry['nim'], 1, 4);

            $student = Student::query()->firstOrCreate(
                ['university_id' => $university->id, 'nim' => $entry['nim']],
                [
                    'study_program_id' => $studyProgram->id,
                    'name' => $entry['name'],
                    'admission_year' => $admissionYear,
                    'status' => StudentStatus::Active,
                    'enrolled_at' => "{$admissionYear}-08-01",
                ],
            );

            if ($student->email === null) {
                $student->update(['email' => AtmaJayaAccountSeeder::studentEmail($student->nim)]);
            }

            return $student;
        });

        (new StudentUserAccountSeeder)->linkStudents($students);

        foreach ($students as $student) {
            KrsItem::query()->firstOrCreate(
                ['student_id' => $student->id, 'class_section_id' => $classSection->id],
                [
                    'university_id' => $university->id,
                    'academic_term_id' => $classSection->academic_term_id,
                    'status' => KrsItemStatus::Enrolled,
                ],
            );
        }
    }

    private function lecturer(): Lecturer
    {
        $user = User::query()->where('email', self::LECTURER_EMAIL)->firstOrFail();

        return app(LecturerIdentity::class)->lecturerFor($user)
            ?? throw new RuntimeException(
                'Akun '.self::LECTURER_EMAIL.' belum tertaut ke data dosen UAJ — jalankan LecturerUserAccountSeeder lebih dulu.',
            );
    }

    private function seedClassSection(University $university, StudyProgram $studyProgram, Lecturer $lecturer): ClassSection
    {
        $course = Course::query()
            ->where('university_id', $university->id)
            ->where('code', self::COURSE_CODE)
            ->firstOrFail();

        $currentTerm = AcademicTerm::query()
            ->where('university_id', $university->id)
            ->where('is_current', true)
            ->firstOrFail();

        $classSection = ClassSection::query()->firstOrCreate(
            [
                'university_id' => $university->id,
                'course_id' => $course->id,
                'academic_term_id' => $currentTerm->id,
                'class_code' => self::CLASS_CODE,
            ],
            [
                'study_program_id' => $studyProgram->id,
                'lecturer_id' => $lecturer->id,
                'capacity' => 50,
                'is_active' => true,
            ],
        );

        if ($classSection->lecturer_id === null) {
            $classSection->update(['lecturer_id' => $lecturer->id]);
        }

        return $classSection;
    }
}
