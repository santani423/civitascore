<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * source_key — penanda tetap soal hasil impor (mis. "uas-ksi/tambahan/07"),
 * unik per universitas, supaya seeder impor tetap idempotent walau dosen
 * kemudian mengubah teks soalnya. Soal buatan dosen tetap null.
 *
 * answer_key_status — lihat Modules\Academic\Enums\AnswerKeyStatus. Bawaan
 * 'verified', jadi seluruh soal yang sudah ada tidak berubah perilakunya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('question_bank_items', function (Blueprint $table): void {
            $table->string('source_key', 100)->nullable()->after('topic');
            $table->string('answer_key_status', 32)->default('verified')->after('points');

            $table->unique(['university_id', 'source_key']);
            $table->index(['university_id', 'answer_key_status']);
        });
    }

    public function down(): void
    {
        Schema::table('question_bank_items', function (Blueprint $table): void {
            $table->dropUnique(['university_id', 'source_key']);
            $table->dropIndex(['university_id', 'answer_key_status']);
            $table->dropColumn(['source_key', 'answer_key_status']);
        });
    }
};
