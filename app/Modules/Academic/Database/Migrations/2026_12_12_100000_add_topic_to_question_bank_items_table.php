<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kategori/topik materi soal bank (mis. "Database dan SQL") — opsional,
 * teks bebas, untuk mengelompokkan dan memfilter soal di halaman Bank Soal.
 * Soal lama tetap null (tanpa kategori).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('question_bank_items', function (Blueprint $table): void {
            $table->string('topic', 100)->nullable()->after('course_id');
            $table->index(['university_id', 'topic']);
        });
    }

    public function down(): void
    {
        Schema::table('question_bank_items', function (Blueprint $table): void {
            $table->dropIndex(['university_id', 'topic']);
            $table->dropColumn('topic');
        });
    }
};
