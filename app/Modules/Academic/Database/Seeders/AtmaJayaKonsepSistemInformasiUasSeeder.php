<?php

namespace Modules\Academic\Database\Seeders;

use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\QuestionBankItem;
use Modules\Academic\Models\QuestionBankItemOption;
use Modules\Tenancy\Models\University;

/**
 * Soal UAS (Ujian Akhir Semester) mata kuliah SFT 101 Concept of Information
 * System (Konsep Sistem Informasi) di Universitas Katolik Indonesia Atma Jaya
 * (kode UAJ), dosen Ir. Eugenius Kau Suni, S.T., M.T. Sumber: dokumen
 * "Soal UAS Konsep Sistem Informasi.docx" — 20 soal pilihan ganda A–E.
 * Pertanyaan dan opsi disalin persis dari dokumen (termasuk "...." dan
 * apostrof lurus pada "Porter's"); kunci jawaban ("answer") adalah kunci
 * resmi di bagian akhir dokumen, bukan tebakan. "topic" adalah pengelompokan
 * materi dari dosen. QUESTIONS dikunci nomor soal sumber (1–20).
 *
 * Dokumen tidak mencantumkan bobot nilai: setiap soal diberi 5 poin supaya
 * 20 soal berjumlah 100.
 *
 * Mata kuliah SFT 101 dibuat AtmaJayaStudentSeeder (harus jalan lebih
 * dulu — lihat DemoUniversitiesSeeder).
 *
 * Idempotent dan tidak menimpa data: soal dicari per (university_id,
 * course_id, question_text) dengan firstOrNew, dan opsi jawaban hanya
 * dibuat ketika soalnya baru dibuat — perubahan dosen lewat halaman Bank
 * Soal (opsi, kunci, poin, kategori) tidak dikembalikan saat seeder diulang.
 * Soal lain di Bank Soal tidak disentuh. Semua penulisan dalam satu
 * transaksi, jadi kegagalan di tengah tidak meninggalkan soal tanpa opsi.
 * Jalankan terpisah:
 * php artisan db:seed --class="Modules\\Academic\\Database\\Seeders\\AtmaJayaKonsepSistemInformasiUasSeeder"
 */
class AtmaJayaKonsepSistemInformasiUasSeeder extends Seeder
{
    public const COURSE_CODE = 'SFT 101';

    public const POINTS = 5;

    public const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

    /**
     * @var array<int, array{topic: string, text: string, options: array<int, string>, answer: string}>
     *                                                                                                  Dikunci nomor soal; "options" berurutan A–E; "answer" = huruf kunci jawaban.
     */
    public const QUESTIONS = [
        1 => [
            'topic' => 'Konsep Sistem Informasi',
            'text' => 'Dalam sebuah organisasi, sistem informasi memiliki peran penting dalam mendukung kegiatan operasional dan pengambilan keputusan. Manakah pernyataan yang paling tepat menggambarkan konsep sistem informasi?',
            'options' => [
                'Sekumpulan perangkat komputer yang digunakan untuk menyimpan dokumen organisasi.',
                'Kombinasi manusia, teknologi, data, dan prosedur yang saling berinteraksi untuk menghasilkan informasi.',
                'Aplikasi yang digunakan untuk mengakses internet dan mengirimkan email.',
                'Teknologi yang hanya berfungsi untuk mengolah data keuangan perusahaan.',
                'Sekumpulan perangkat keras yang digunakan untuk menjalankan program komputer.',
            ],
            'answer' => 'B',
        ],
        2 => [
            'topic' => 'Konsep Sistem Informasi',
            'text' => 'Sebuah perusahaan menggunakan sistem informasi untuk mengolah data penjualan harian menjadi laporan pendapatan bulanan. Dalam konsep sistem informasi, aktivitas mengubah data mentah menjadi informasi yang bermanfaat disebut ....',
            'options' => [
                'Input',
                'Output',
                'Processing',
                'Feedback',
                'Storage',
            ],
            'answer' => 'C',
        ],
        3 => [
            'topic' => 'Database dan SQL',
            'text' => 'Sebuah universitas memiliki database mahasiswa yang terdiri atas NIM, nama, program studi, alamat, dan tahun masuk. Dalam struktur basis data relasional, kumpulan data yang menggambarkan satu orang mahasiswa disebut ....',
            'options' => [
                'Field',
                'Record',
                'Database',
                'Query',
                'Relationship',
            ],
            'answer' => 'B',
        ],
        4 => [
            'topic' => 'Database dan SQL',
            'text' => 'Sebuah perusahaan memiliki beberapa departemen yang menggunakan data pelanggan yang sama. Untuk menghindari duplikasi data dan menjaga konsistensi informasi, perusahaan sebaiknya menerapkan ....',
            'options' => [
                'Data redundancy',
                'Data duplication',
                'Database Management System (DBMS)',
                'File processing secara terpisah',
                'Manual data entry',
            ],
            'answer' => 'C',
        ],
        5 => [
            'topic' => 'Database dan SQL',
            'text' => 'Dalam database penjualan, setiap transaksi memiliki nomor transaksi yang unik dan tidak boleh sama dengan transaksi lainnya. Dalam konsep database relasional, atribut nomor transaksi tersebut berfungsi sebagai ....',
            'options' => [
                'Foreign Key',
                'Primary Key',
                'Secondary Data',
                'Query Key',
                'Composite Attribute',
            ],
            'answer' => 'B',
        ],
        6 => [
            'topic' => 'Database dan SQL',
            'text' => 'Sebuah perusahaan ingin mengetahui total penjualan produk berdasarkan kategori dalam database MySQL. Perintah SQL yang paling tepat digunakan untuk mengelompokkan data berdasarkan kategori adalah ....',
            'options' => [
                'ORDER BY',
                'DELETE',
                'GROUP BY',
                'INSERT INTO',
                'UPDATE',
            ],
            'answer' => 'C',
        ],
        7 => [
            'topic' => 'Business Process Analysis',
            'text' => 'Sebuah perusahaan mengalami keterlambatan dalam memproses pesanan pelanggan karena proses persetujuan masih dilakukan secara manual melalui dokumen kertas. Dalam analisis proses bisnis, langkah pertama yang paling tepat dilakukan adalah ....',
            'options' => [
                'Langsung membeli perangkat komputer baru.',
                'Mengidentifikasi dan memetakan proses bisnis yang sedang berjalan (As-Is Process).',
                'Mengganti seluruh karyawan administrasi.',
                'Menghapus seluruh prosedur persetujuan.',
                'Membuat aplikasi tanpa melakukan analisis kebutuhan.',
            ],
            'answer' => 'B',
        ],
        8 => [
            'topic' => 'Porter\'s Five Forces',
            'text' => 'Dalam konsep Porter\'s Five Forces, sebuah perusahaan e-commerce menghadapi persaingan yang semakin ketat karena banyak perusahaan baru menawarkan produk dan layanan serupa. Kondisi tersebut termasuk kekuatan ....',
            'options' => [
                'Bargaining Power of Suppliers.',
                'Bargaining Power of Buyers.',
                'Threat of New Entrants.',
                'Threat of Substitute Products.',
                'Rivalry Among Existing Competitors.',
            ],
            'answer' => 'E',
        ],
        9 => [
            'topic' => 'Porter\'s Five Forces',
            'text' => 'Sebuah perusahaan ritel menerapkan sistem informasi untuk menganalisis perilaku pelanggan, memantau harga pesaing, dan mengetahui tren pasar. Dalam perspektif strategi bisnis Porter, penggunaan sistem informasi tersebut terutama bertujuan untuk ....',
            'options' => [
                'Mengurangi seluruh aktivitas pemasaran.',
                'Meningkatkan keunggulan kompetitif perusahaan.',
                'Menghilangkan kebutuhan terhadap sumber daya manusia.',
                'Mengurangi penggunaan database perusahaan.',
                'Menghapus seluruh pesaing dari pasar.',
            ],
            'answer' => 'B',
        ],
        10 => [
            'topic' => 'Porter\'s Five Forces',
            'text' => 'Sebuah perusahaan manufaktur sangat bergantung pada satu pemasok bahan baku utama. Pemasok tersebut menaikkan harga bahan baku sehingga biaya produksi perusahaan meningkat. Dalam Porter\'s Five Forces, kondisi tersebut menggambarkan ....',
            'options' => [
                'Threat of New Entrants.',
                'Rivalry Among Existing Competitors.',
                'Bargaining Power of Suppliers.',
                'Bargaining Power of Buyers.',
                'Threat of Substitute Products.',
            ],
            'answer' => 'C',
        ],
        11 => [
            'topic' => 'Office Automation System',
            'text' => 'Sebuah perusahaan menggunakan Microsoft 365 untuk mengelola dokumen, membuat laporan, melakukan rapat daring, dan berbagi informasi antarpegawai. Penerapan teknologi tersebut merupakan contoh ....',
            'options' => [
                'Transaction Processing System.',
                'Office Automation System.',
                'Executive Information System.',
                'Expert System.',
                'Supply Chain Management.',
            ],
            'answer' => 'B',
        ],
        12 => [
            'topic' => 'Office Automation System',
            'text' => 'Manakah manfaat utama penerapan Office Automation System (OAS) dalam suatu organisasi?',
            'options' => [
                'Menggantikan seluruh fungsi manajemen perusahaan.',
                'Menghilangkan kebutuhan terhadap sistem database.',
                'Meningkatkan efisiensi komunikasi, dokumentasi, dan kolaborasi pekerjaan administratif.',
                'Mengelola seluruh transaksi keuangan secara otomatis tanpa sistem lain.',
                'Menggantikan seluruh proses pengambilan keputusan strategis.',
            ],
            'answer' => 'C',
        ],
        13 => [
            'topic' => 'Customer Relationship Management',
            'text' => 'Sebuah perusahaan menggunakan aplikasi CRM untuk menyimpan riwayat pembelian, keluhan, dan preferensi pelanggan. Tujuan utama penerapan sistem tersebut adalah ....',
            'options' => [
                'Mengurangi jumlah pelanggan perusahaan.',
                'Meningkatkan hubungan dan loyalitas pelanggan.',
                'Menghapus seluruh data transaksi pelanggan.',
                'Mengurangi interaksi perusahaan dengan pelanggan.',
                'Menggantikan seluruh kegiatan produksi.',
            ],
            'answer' => 'B',
        ],
        14 => [
            'topic' => 'Customer Relationship Management',
            'text' => 'Sebuah perusahaan e-commerce mengirimkan promosi produk berdasarkan riwayat pencarian dan pembelian setiap pelanggan. Fitur CRM yang paling relevan dengan aktivitas tersebut adalah ....',
            'options' => [
                'Customer Segmentation dan Personalization.',
                'Inventory Management.',
                'Payroll Management.',
                'Production Planning.',
                'Network Management.',
            ],
            'answer' => 'A',
        ],
        15 => [
            'topic' => 'Customer Relationship Management',
            'text' => 'Dalam penerapan CRM, perusahaan membagi pelanggan menjadi beberapa kelompok berdasarkan usia, lokasi, pendapatan, dan pola pembelian. Aktivitas tersebut dikenal sebagai ....',
            'options' => [
                'Data Encryption.',
                'Data Migration.',
                'Customer Segmentation.',
                'Data Backup.',
                'System Integration.',
            ],
            'answer' => 'C',
        ],
        16 => [
            'topic' => 'Transaction Processing System',
            'text' => 'Sebuah supermarket menggunakan sistem kasir yang secara otomatis mencatat setiap transaksi pembelian, menghitung total pembayaran, dan memperbarui jumlah persediaan barang. Sistem tersebut termasuk ....',
            'options' => [
                'Management Information System.',
                'Decision Support System.',
                'Transaction Processing System.',
                'Executive Information System.',
                'Office Automation System.',
            ],
            'answer' => 'C',
        ],
        17 => [
            'topic' => 'Transaction Processing System',
            'text' => 'Dalam sebuah sistem perbankan, ketika nasabah melakukan transfer uang, sistem harus memastikan saldo pengirim berkurang dan saldo penerima bertambah secara konsisten. Karakteristik TPS yang paling penting dalam proses tersebut adalah ....',
            'options' => [
                'Visualisasi data.',
                'Integritas dan keakuratan transaksi.',
                'Desain tampilan aplikasi.',
                'Pengelolaan dokumen digital.',
                'Analisis tren pasar.',
            ],
            'answer' => 'B',
        ],
        18 => [
            'topic' => 'Transaction Processing System',
            'text' => 'Sebuah perusahaan menerima ribuan transaksi penjualan setiap hari. Setiap transaksi harus dicatat dan diproses segera setelah terjadi agar informasi persediaan selalu diperbarui. Model pemrosesan transaksi yang paling sesuai adalah ....',
            'options' => [
                'Batch Processing.',
                'Offline Processing.',
                'Manual Processing.',
                'Real-Time Processing.',
                'Periodic Reporting.',
            ],
            'answer' => 'D',
        ],
        19 => [
            'topic' => 'Internet of Things',
            'text' => 'Sebuah perusahaan pertanian menggunakan sensor yang dipasang di lahan untuk mengukur kelembapan tanah dan suhu lingkungan. Data sensor dikirimkan melalui internet ke aplikasi untuk membantu menentukan waktu penyiraman tanaman. Teknologi tersebut merupakan penerapan ....',
            'options' => [
                'Artificial Intelligence saja.',
                'Internet of Things (IoT).',
                'Office Automation System.',
                'Transaction Processing System.',
                'Database Management System.',
            ],
            'answer' => 'B',
        ],
        20 => [
            'topic' => 'Internet of Things',
            'text' => 'Sebuah perusahaan logistik memasang sensor GPS dan sensor suhu pada kendaraan pengangkut makanan beku. Data tersebut digunakan untuk memantau posisi kendaraan dan memastikan suhu penyimpanan tetap sesuai standar. Manfaat utama penerapan IoT dalam kasus tersebut adalah ....',
            'options' => [
                'Menghilangkan seluruh kebutuhan tenaga kerja.',
                'Mengurangi kebutuhan terhadap jaringan internet.',
                'Memungkinkan pemantauan kondisi dan lokasi secara real-time.',
                'Menggantikan seluruh sistem manajemen perusahaan.',
                'Menghapus kebutuhan terhadap sistem informasi logistik.',
            ],
            'answer' => 'C',
        ],
    ];

    public function run(): void
    {
        $university = University::query()->where('code', 'UAJ')->firstOrFail();

        $context = app(TenantContext::class);
        $previousUniversityId = $context->universityId();
        $context->setUniversityId($university->id);

        try {
            DB::transaction(fn () => $this->seed($university));
        } finally {
            $context->setUniversityId($previousUniversityId);
        }
    }

    private function seed(University $university): void
    {
        $course = Course::query()
            ->where('university_id', $university->id)
            ->where('code', self::COURSE_CODE)
            ->firstOrFail();

        // Satu timestamp untuk seluruh batch: daftar Bank Soal diurutkan
        // created_at lalu id (ULID, monoton), jadi soal tetap tampil urut
        // nomor 1–20 walau impor melewati batas detik.
        $importedAt = now();

        foreach (self::QUESTIONS as $question) {
            $item = QuestionBankItem::query()->firstOrNew(
                ['university_id' => $university->id, 'course_id' => $course->id, 'question_text' => $question['text']],
                ['topic' => $question['topic'], 'points' => self::POINTS],
            );

            if ($item->exists) {
                continue;
            }

            $item->created_at = $importedAt;
            $item->updated_at = $importedAt;
            $item->save();

            foreach ($question['options'] as $index => $optionText) {
                QuestionBankItemOption::query()->create([
                    'university_id' => $university->id,
                    'question_bank_item_id' => $item->id,
                    'option_text' => $optionText,
                    'is_correct' => self::OPTION_LETTERS[$index] === $question['answer'],
                    'order_index' => $index,
                ]);
            }
        }
    }
}
