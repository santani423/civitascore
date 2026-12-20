<?php

namespace Modules\Academic\Database\Seeders;

use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Modules\Academic\Enums\AnswerKeyStatus;
use Modules\Academic\Models\Course;
use Modules\Academic\Models\QuestionBankItem;
use Modules\Academic\Models\QuestionBankItemOption;
use Modules\Tenancy\Models\University;

/**
 * Soal UAS (Ujian Akhir Semester) mata kuliah SFT 101 Concept of Information
 * System (Konsep Sistem Informasi) di Universitas Katolik Indonesia Atma Jaya
 * (kode UAJ), dosen Ir. Eugenius Kau Suni, S.T., M.T. Sumber satu-satunya:
 * "Soal UAS Konsep Sistem Informasi-rev1.pdf" — 40 soal pilihan ganda, semua
 * dengan 5 opsi (200 opsi):
 *
 * - QUESTIONS (bagian utama, nomor 1–20): opsi A–E. "answer" adalah kunci
 *   resmi dari bagian "Kunci Jawaban" dokumen; soal disimpan terverifikasi.
 * - ADDITIONAL_QUESTIONS (bagian "Tambahan Soal", nomor 1–20 = soal 21–40):
 *   opsi a–e. Dokumen TIDAK memuat kunci resmi untuk bagian ini. "answer"
 *   adalah kunci KANDIDAT hasil analisis isi soal (sama dengan opsi yang
 *   dicetak tebal di dokumen), jadi soal disimpan dengan status
 *   AnswerKeyStatus::PendingVerification: tampil di Bank Soal, tetapi tidak
 *   dapat diterapkan ke ujian sampai dosen memverifikasi kuncinya.
 *
 * Teks disalin dari dokumen apa adanya, termasuk ejaan yang keliru (mis.
 * "Meningatkan", "Produden", "dab", "Thread of Substitutes") — perbaikan
 * diserahkan ke dosen. Yang dirapikan hanya tata letak: baris PDF digabung
 * menjadi satu kalimat ("multi-" di akhir baris + "vendor" = "multi-vendor"),
 * spasi ganda dan spasi di ujung dirapatkan. Opsi disimpan menurut urutannya
 * (order_index), jadi label dokumen yang keliru (tambahan 7: a, b, b, d, e;
 * 8: a, b, d, d, e; 9: a, b, c, d, d; 17: a, b, c, c, e) tampil sebagai A–E;
 * huruf "answer" mengikuti urutan itu. "topic" memakai kategori yang sudah
 * ada, ditambah Artificial Intelligence, Supply Chain Management, dan Human
 * Resource Information System.
 *
 * Dokumen tidak mencantumkan bobot nilai: setiap soal diberi 5 poin. Skor
 * ujian dihitung sebagai persentase poin, jadi bobot ini hanya berarti
 * "setiap soal sama berat".
 *
 * Mata kuliah SFT 101 dibuat AtmaJayaStudentSeeder (harus jalan lebih
 * dulu — lihat DemoUniversitiesSeeder).
 *
 * SINKRONISASI, aman diulang. Setiap soal punya source_key tetap
 * (sourceKey(), mis. "uas-ksi/tambahan/07"); soal dari seeder versi pertama
 * (belum ber-source_key) dikenali dari teksnya lalu diadopsi — tidak ada soal
 * kembar. Untuk soal yang sudah ada:
 * - Isi yang berasal dari dokumen disamakan dengan dokumen: teks soal, teks
 *   dan urutan opsi (opsi diganti seluruhnya bila berbeda), serta kunci
 *   resmi soal utama.
 * - Soal tambahan yang isinya berubah kembali ke kunci kandidat dan status
 *   perlu verifikasi (verifikasi lama berlaku untuk isi lama). Bila isinya
 *   sudah sama dengan dokumen, kunci dan status verifikasi dari dosen
 *   dipertahankan.
 * - Kategori, poin, dan mata kuliah (tidak ada di dokumen) tidak disentuh.
 * - Soal yang sudah sama dengan dokumen tidak ditulis ulang sama sekali.
 * Ujian yang sudah menerapkan soal ini tidak berubah: penerapan ke ujian
 * menyalin soal (lihat QuestionBankService::applyToExam()). Soal lain di
 * Bank Soal tidak disentuh. Semua penulisan dalam satu transaksi.
 * Jalankan terpisah:
 * php artisan db:seed --class="Modules\\Academic\\Database\\Seeders\\AtmaJayaKonsepSistemInformasiUasSeeder"
 */
class AtmaJayaKonsepSistemInformasiUasSeeder extends Seeder
{
    public const COURSE_CODE = 'SFT 101';

    public const POINTS = 5;

    public const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

    public const SECTION_MAIN = 'utama';

    public const SECTION_ADDITIONAL = 'tambahan';

    /**
     * Bagian utama, dikunci nomor soal 1–20; "options" berurutan A–E;
     * "answer" = huruf kunci resmi dokumen.
     *
     * @var array<int, array{topic: string, text: string, options: array<int, string>, answer: string}>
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

    /**
     * Bagian "Tambahan Soal", dikunci nomor soal 1–20 (= soal 21–40);
     * "options" berurutan (tampil A–E); "answer" = huruf kunci KANDIDAT —
     * bukan kunci resmi, disimpan dengan status perlu verifikasi.
     *
     * @var array<int, array{topic: string, text: string, options: array<int, string>, answer: string}>
     */
    public const ADDITIONAL_QUESTIONS = [
        1 => [
            'topic' => 'Database dan SQL',
            'text' => 'Serangkaian aktivitas, kebijakan, prosedur, dan teknologi yang digunakan organisasi untuk mengelola data sepanjang siklus hidupnya adalah',
            'options' => [
                'Manajemen Data',
                'Pemeliharaan Data',
                'Penyimpanan Data',
                'Pengelolaan Informasi',
                'Semua Benar',
            ],
            'answer' => 'A',
        ],
        2 => [
            'topic' => 'Database dan SQL',
            'text' => 'Kumpulan data yang disimpan secara terstruktur dan saling berhubungan sehingga dapat dikelola, diakses, diperbarui, dan digunakan untuk memenuhi kebutuhan informasi suatu organisasi adalah',
            'options' => [
                'Record',
                'Database',
                'File',
                'Field',
                'Semua Benar',
            ],
            'answer' => 'B',
        ],
        3 => [
            'topic' => 'Database dan SQL',
            'text' => 'Salah satu perangkat lunak (software) Database Management System (DBMS) yang digunakan untuk membuat, mengelola, menyimpan, mengakses, memperbarui, dan mengendalikan basis data adalah kecuali',
            'options' => [
                'MySQL',
                'Microsoft SQL Server',
                'Oracle',
                'Python',
                'Semua Benar',
            ],
            'answer' => 'D',
        ],
        4 => [
            'topic' => 'Porter\'s Five Forces',
            'text' => 'Yang tidak termasuk dalam lima kekuatan utama Porter\'s Five Forces adalah',
            'options' => [
                'Threat of New Entrants',
                'Bargaining Power of Suppliers',
                'Bargaining Power of Buyers',
                'Threat of Rivalry Suppliers',
                'Rivalry Among Competitors',
            ],
            'answer' => 'D',
        ],
        5 => [
            'topic' => 'Transaction Processing System',
            'text' => 'Sistem yang mencatat, memproses, dan menyimpan data transaksi rutin, adalah',
            'options' => [
                'Transaction Processing System',
                'Structured Daily Recording',
                'Transaction Reporting System',
                'Automatic Operating System',
                'Semua Benar',
            ],
            'answer' => 'A',
        ],
        // Kandidat ambigu: C ("Mendukung Pengambilan Keputusan") juga dapat dibela.
        6 => [
            'topic' => 'Transaction Processing System',
            'text' => 'Apa manfaat Transaction Processing System (TPS) bagi organisasi?',
            'options' => [
                'Meningatkan Pendapatan',
                'Layanan lebih cepat dan rapi',
                'Mendukung Pengambilan Keputusan',
                'Mengubah sistem database',
                'Layanan produksi sistem',
            ],
            'answer' => 'B',
        ],
        // Label opsi di dokumen: a, b, b, d, e (tanpa c) — disimpan menurut urutan, tampil A–E.
        7 => [
            'topic' => 'Artificial Intelligence',
            'text' => 'Teknologi yang memungkinkan komputer dan mesin untuk mensimulasikan pembelajaran, pemahaman, pemecahan masalah, pengambilan keputusan, kreativitas, dan otonomi manusia adalah',
            'options' => [
                'Decision Support system',
                'Artificial intelligence',
                'Human Capital Learning',
                'Learning and problem-solving',
                'Decision Making system',
            ],
            'answer' => 'B',
        ],
        // Label opsi di dokumen: a, b, d, d, e (tanpa c) — disimpan menurut urutan, tampil A–E.
        8 => [
            'topic' => 'Artificial Intelligence',
            'text' => 'Yang tidak termasuk dalam kecerdasan buatan adalah',
            'options' => [
                'Machine Learning',
                'Deep Learning',
                'Natural Language Processing (NLP)',
                'State Intelligence Agency',
                'Generative AI',
            ],
            'answer' => 'D',
        ],
        // Label opsi di dokumen: a, b, c, d, d (opsi kelima berlabel d) — disimpan menurut urutan, tampil A–E.
        9 => [
            'topic' => 'Customer Relationship Management',
            'text' => 'Yang termasuk komponen dari Customer Relationship Management (CRM) adalah',
            'options' => [
                'People, Process, and Technology',
                'Technology, Capital, and Relation',
                'People, Low, and Systems',
                'Regulation, Conceptual, and Technology',
                'Regulation, Process, and Technology',
            ],
            'answer' => 'A',
        ],
        10 => [
            'topic' => 'Internet of Things',
            'text' => 'Jaringan benda fisik yang dilengkapi sensor, perangkat lunak, dan konektivitas, sehingga dapat mengumpulkan dan bertukar data lewat internet adalah',
            'options' => [
                'Wi-Fi',
                'IoT',
                'Cloud',
                'LoRa',
                'Machine',
            ],
            'answer' => 'B',
        ],
        11 => [
            'topic' => 'Internet of Things',
            'text' => 'Sensor tanah di suatu lahan pertanian yang mengatur penyiraman otomatis merupakan salah satu contoh dari penerapan :',
            'options' => [
                'Artificial intelligence',
                'Transaction Processing System',
                'Internet of Things',
                'Smart Learning',
                'Semua Benar',
            ],
            'answer' => 'C',
        ],
        // Kandidat ambigu: urutan A (sensor–aktuator) juga dipakai sebagian literatur.
        12 => [
            'topic' => 'Internet of Things',
            'text' => 'Berikut ini adalah tahapan dan cara kerja Internet of Things (IoT)',
            'options' => [
                'Sensor - Kirim Data - Proses Data - Kirim Data - Tindakan',
                'Kumpul Data - Kirim Data - Proses Data - Analisis dan Keputusan - Penyajian Informasi',
                'Kirim Data - Transfer Data - Proses Data - Analisis dan Keputusan - Penyajian Informasi',
                'Tindakan (Action) - Sensor - Proses Data - Analisis Data - Sajikan Informasi',
                'Semua Benar',
            ],
            'answer' => 'B',
        ],
        13 => [
            'topic' => 'Customer Relationship Management',
            'text' => 'Strategi tingkat korporasi yang berfokus pada pembangunan dan pemeliharaan hubungan jangka panjang dengan pelanggan adalah',
            'options' => [
                'Customer Relationship Management (CRM)',
                'Transaction Processing System (TPS)',
                'Database Management System (DBMS)',
                'Supply Chain Management (SCM)',
                'Transaction Processing Unit (TPU)',
            ],
            'answer' => 'A',
        ],
        14 => [
            'topic' => 'Supply Chain Management',
            'text' => 'Pihak yang terlibat dalam kegiatan yang berkaitan dengan Supply Chain Management (SCM) adalah',
            'options' => [
                'Pemasok, Produsen, dan Customer',
                'Distributor Retail, dan Market',
                'Pengecer, Custumer, dan Finance',
                'Produsen, Warehouse, dan Market',
                'Konsumen, Produden, dan Finance',
            ],
            'answer' => 'A',
        ],
        15 => [
            'topic' => 'Supply Chain Management',
            'text' => 'Fungsi dari Supply Chain Management yang memilih pemasok dan memastikan bahan baku tersedia sesuai standar kualitas adalah',
            'options' => [
                'Planning',
                'Inventory Management',
                'Procurement',
                'Production Management',
                'Execution',
            ],
            'answer' => 'C',
        ],
        16 => [
            'topic' => 'Office Automation System',
            'text' => 'Sistem yang terkait dengan penggunaan perangkat komputer, jaringan internet, dan aplikasi untuk mengerjakan pekerjaan administrasi kantor secara otomatis dan terintegrasi adalah',
            'options' => [
                'Customer Relationship Management (CRM)',
                'Transaction Processing System (TPS)',
                'Office Automation System (OAS)',
                'Supply Chain Management (SCM)',
                'Education Learning Center (ELC)',
            ],
            'answer' => 'C',
        ],
        // Label opsi di dokumen: a, b, c, c, e (tanpa d) — disimpan menurut urutan, tampil A–E.
        17 => [
            'topic' => 'Human Resource Information System',
            'text' => 'Penggabungan strategis antara teknologi informasi dan manajemen sumber daya manusia untuk mengelola data serta aktivitas karyawan secara efisien, dalam bidang sistem informasi disebut sebagai',
            'options' => [
                'Human Resource Information System (HRIS)',
                'Information System of Human Development (ISHD)',
                'Employee Planning and Development System (EPDS)',
                'Human Resource Development System (HRDS)',
                'Information Management System (IMS)',
            ],
            'answer' => 'A',
        ],
        // Kandidat ambigu: A dan C juga berisi fitur HRIS, dan E ("Semua Benar") ikut menjadi pilihan.
        18 => [
            'topic' => 'Human Resource Information System',
            'text' => 'Pada suatu sistem informasi sumber daya manusia, fitur Utama yang sangat penting dan diperlukan adalah :',
            'options' => [
                'Fitur cuti, absensi, dan pelaporan kerja rutin',
                'Rekturtmen dan pendaftaran, pengelolan gaji dan jadwal, serta layanan mandiri karyawan',
                'Usulan kenaikan gaji, penilaian kinerja tahunan, dan pencatatan kehadiran',
                'Integrasi tandatangan elektronik, cuti kehamilan dan libur Panjang, pedaftaran ulang',
                'Semua Benar',
            ],
            'answer' => 'B',
        ],
        // Kandidat ambigu: D (Hyper Personalization) juga terkait rekomendasi produk.
        19 => [
            'topic' => 'Artificial Intelligence',
            'text' => 'Penggunaan model machine learning untuk memprediksi hasil analisis termasuk memdapatkan rekomendasi suatu produk termasuk',
            'options' => [
                'Predictive Analytics',
                'Inventory Management',
                'Omnichannel Seamless',
                'Hyper Personalization',
                'Big Data Analysis',
            ],
            'answer' => 'A',
        ],
        20 => [
            'topic' => 'Porter\'s Five Forces',
            'text' => 'Penerapan strategi sistem informasi untuk menekan ketergantungan pada satu pemasok melalui transparansi harga, lelang elektronik, dan otomatisasi pengadaan dengan memanfaatkan E-Procurement dab Supply Chain Management (SCM) multi-vendor adalah cara terbaik menghadapi :',
            'options' => [
                'Bargaining Power of Suppliers',
                'Bargaining Power of Buyers',
                'Thread of Substitutes',
                'Threat of New Entrans',
                'The Power of Substitution',
            ],
            'answer' => 'A',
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

    /** Penanda tetap satu soal sumber, mis. "uas-ksi/utama/01" atau "uas-ksi/tambahan/20". */
    public static function sourceKey(string $section, int $number): string
    {
        return sprintf('uas-ksi/%s/%02d', $section, $number);
    }

    private function seed(University $university): void
    {
        $course = Course::query()
            ->where('university_id', $university->id)
            ->where('code', self::COURSE_CODE)
            ->firstOrFail();

        // Satu timestamp untuk seluruh batch: daftar Bank Soal diurutkan
        // created_at lalu id (ULID, monoton), jadi soal baru tetap tampil
        // urut utama 1–20 lalu tambahan 1–20 walau impor melewati batas detik.
        $syncedAt = now();

        foreach (self::QUESTIONS as $number => $question) {
            $this->sync($university, $course, self::sourceKey(self::SECTION_MAIN, $number), $question, true, $syncedAt);
        }

        foreach (self::ADDITIONAL_QUESTIONS as $number => $question) {
            $this->sync($university, $course, self::sourceKey(self::SECTION_ADDITIONAL, $number), $question, false, $syncedAt);
        }
    }

    /**
     * @param  array{topic: string, text: string, options: array<int, string>, answer: string}  $question
     * @param  bool  $officialKey  true = "answer" kunci resmi dokumen; false = kunci kandidat yang perlu diverifikasi dosen.
     */
    private function sync(University $university, Course $course, string $sourceKey, array $question, bool $officialKey, CarbonImmutable $syncedAt): void
    {
        $item = QuestionBankItem::query()
            ->where('university_id', $university->id)
            ->where('source_key', $sourceKey)
            ->first()
            // Hasil seeder versi pertama: belum punya source_key, dikenali dari teksnya.
            ?? QuestionBankItem::query()
                ->where('university_id', $university->id)
                ->where('course_id', $course->id)
                ->whereNull('source_key')
                ->where('question_text', $question['text'])
                ->oldest()
                ->orderBy('id')
                ->first();

        if ($item === null) {
            $this->create($university, $course, $sourceKey, $question, $officialKey, $syncedAt);

            return;
        }

        $item->source_key = $sourceKey;
        $item->question_text = $question['text'];
        $textChanged = $item->isDirty('question_text');

        $options = $item->options()->orderBy('order_index')->get();
        $optionsChanged = $options->pluck('option_text')->all() !== $question['options'];
        $keyChanged = false;

        if ($optionsChanged) {
            $item->options()->delete();
            $this->createOptions($university, $item, $question);
        } elseif ($officialKey) {
            $correctIndex = array_search($question['answer'], self::OPTION_LETTERS, true);

            foreach ($options->values() as $index => $option) {
                $option->is_correct = $index === $correctIndex;

                if ($option->isDirty('is_correct')) {
                    $option->save();
                    $keyChanged = true;
                }
            }
        }

        if ($officialKey) {
            $item->answer_key_status = AnswerKeyStatus::Verified;
        } elseif ($textChanged || $optionsChanged) {
            $item->answer_key_status = AnswerKeyStatus::PendingVerification;
        }

        // updated_at hanya bergerak bila isi soal benar-benar berubah — bukan
        // saat soal lama sekadar diberi source_key atau sudah sama dengan dokumen.
        if ($textChanged || $optionsChanged || $keyChanged || $item->isDirty('answer_key_status')) {
            $item->updated_at = $syncedAt;
        }

        $item->timestamps = false;
        $item->save();
    }

    /**
     * @param  array{topic: string, text: string, options: array<int, string>, answer: string}  $question
     */
    private function create(University $university, Course $course, string $sourceKey, array $question, bool $officialKey, CarbonImmutable $syncedAt): void
    {
        $item = new QuestionBankItem([
            'university_id' => $university->id,
            'course_id' => $course->id,
            'topic' => $question['topic'],
            'source_key' => $sourceKey,
            'question_text' => $question['text'],
            'points' => self::POINTS,
            'answer_key_status' => $officialKey ? AnswerKeyStatus::Verified : AnswerKeyStatus::PendingVerification,
        ]);
        $item->created_at = $syncedAt;
        $item->updated_at = $syncedAt;
        $item->save();

        $this->createOptions($university, $item, $question);
    }

    /**
     * @param  array{topic: string, text: string, options: array<int, string>, answer: string}  $question
     */
    private function createOptions(University $university, QuestionBankItem $item, array $question): void
    {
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
