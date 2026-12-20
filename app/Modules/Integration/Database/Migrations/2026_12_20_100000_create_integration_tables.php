<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Integration Layer (docs/integrasi/02, 10). Hanya membuat tabel baru
 * berawalan `integration_` — tidak ada tabel modul lain yang diubah, jadi
 * rollback cukup drop tabel-tabel ini.
 *
 * Rahasia (kredensial, token) disimpan di kolom `text` dengan cast
 * `encrypted`/`encrypted:array` (APP_KEY). Payload sinkronisasi yang memuat
 * data pribadi juga terenkripsi; log hanya menyimpan ringkasan tersanitasi.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Registry provider per universitas: konfigurasi non-rahasia + status.
        Schema::create('integration_providers', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->string('code', 40);
            $table->string('environment', 20)->default('sandbox');
            $table->string('sandbox_base_url', 500)->nullable();
            $table->string('production_base_url', 500)->nullable();
            $table->string('api_version', 40)->nullable();
            $table->string('access_status', 30);
            $table->text('access_note')->nullable();
            $table->string('connection_status', 30)->default('NOT_CONFIGURED');
            $table->boolean('is_enabled')->default(false);
            $table->unsignedSmallInteger('timeout_seconds')->default(20);
            $table->unsignedTinyInteger('retry_max_attempts')->default(5);
            $table->json('retry_backoff_seconds')->nullable();
            $table->unsignedSmallInteger('rate_limit_per_minute')->default(60);
            $table->unsignedSmallInteger('token_ttl_minutes')->nullable();
            $table->json('scopes')->nullable();
            $table->text('permission_note')->nullable();
            $table->string('provider_owner')->nullable();
            $table->foreignUlid('integration_admin_id')->nullable()->constrained('users')->nullOnDelete();
            $table->json('settings')->nullable();
            $table->timestampTz('last_health_check_at')->nullable();
            $table->string('last_health_status', 30)->nullable();
            $table->string('last_health_message', 500)->nullable();
            $table->timestampTz('last_successful_sync_at')->nullable();
            $table->timestampsTz();

            $table->unique(['university_id', 'code']);
        });

        // Kredensial per provider & environment. Versi lama tidak dihapus
        // (rotated/revoked) supaya jejak audit utuh; rahasianya dikosongkan saat dicabut.
        Schema::create('integration_credentials', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->foreignUlid('integration_provider_id')->constrained('integration_providers')->cascadeOnDelete();
            $table->string('environment', 20);
            $table->string('credential_type', 30);
            $table->string('label', 150)->nullable();
            $table->text('secret_payload')->nullable();
            $table->json('masked_hint')->nullable();
            $table->unsignedSmallInteger('version')->default(1);
            $table->string('status', 20)->default('active');
            $table->text('access_token')->nullable();
            $table->timestampTz('token_expires_at')->nullable();
            $table->timestampTz('expires_at')->nullable();
            $table->timestampTz('last_used_at')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUlid('rotated_from_id')->nullable()->constrained('integration_credentials')->nullOnDelete();
            $table->timestampTz('revoked_at')->nullable();
            $table->foreignUlid('revoked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('revoke_reason', 500)->nullable();
            $table->timestampsTz();

            $table->index(['integration_provider_id', 'environment', 'status'], 'integration_credentials_lookup_index');
        });

        // Mapping field internal → provider, berversi.
        Schema::create('integration_mappings', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('internal_entity', 60);
            $table->string('external_entity', 100);
            $table->string('operation_type', 20);
            $table->unsignedSmallInteger('version')->default(1);
            $table->string('status', 20)->default('draft');
            $table->string('api_version', 40)->nullable();
            $table->string('external_id_field', 100)->nullable();
            $table->json('key_fields')->nullable();
            $table->json('fields');
            $table->text('notes')->nullable();
            $table->string('source_reference', 500)->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUlid('activated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampTz('activated_at')->nullable();
            $table->timestampsTz();

            $table->unique(['university_id', 'provider_code', 'internal_entity', 'external_entity', 'version'], 'integration_mappings_version_unique');
            $table->index(['university_id', 'provider_code', 'status']);
        });

        // Pemetaan kode referensi (nilai internal → kode provider). Satu-satunya
        // tempat kode referensi nasional disimpan — tidak di-hard-code di kode.
        Schema::create('integration_value_maps', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('code_set', 60);
            $table->string('internal_value', 150);
            $table->string('external_value', 150);
            $table->string('external_label', 255)->nullable();
            $table->boolean('is_active')->default(true);
            $table->string('notes', 500)->nullable();
            $table->foreignUlid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampsTz();

            $table->unique(['university_id', 'provider_code', 'code_set', 'internal_value'], 'integration_value_maps_unique');
        });

        // Daftar nilai referensi yang ditarik dari provider (mis. GetAgama).
        Schema::create('integration_reference_values', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('environment', 20);
            $table->string('code_set', 60);
            $table->string('external_value', 150);
            $table->string('external_label', 255)->nullable();
            $table->json('raw')->nullable();
            $table->timestampTz('fetched_at');
            $table->timestampsTz();

            $table->unique(['university_id', 'provider_code', 'environment', 'code_set', 'external_value'], 'integration_reference_values_unique');
        });

        Schema::create('integration_sync_batches', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->foreignUlid('integration_provider_id')->constrained('integration_providers')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('environment', 20);
            $table->string('internal_entity', 60);
            $table->string('external_entity', 100);
            $table->string('operation_type', 20);
            $table->foreignUlid('integration_mapping_id')->nullable()->constrained('integration_mappings')->nullOnDelete();
            $table->unsignedSmallInteger('mapping_version')->nullable();
            $table->string('api_version', 40)->nullable();
            $table->string('trigger', 20)->default('manual');
            $table->string('status', 30);
            $table->string('correlation_id', 64)->unique();
            $table->json('selection')->nullable();
            $table->unsignedInteger('total_records')->default(0);
            $table->unsignedInteger('valid_records')->default(0);
            $table->unsignedInteger('invalid_records')->default(0);
            $table->unsignedInteger('skipped_records')->default(0);
            $table->unsignedInteger('synced_records')->default(0);
            $table->unsignedInteger('failed_records')->default(0);
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampTz('submitted_at')->nullable();
            $table->foreignUlid('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampTz('approved_at')->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->timestampTz('queued_at')->nullable();
            $table->timestampTz('completed_at')->nullable();
            $table->timestampsTz();

            $table->index(['university_id', 'status']);
        });

        // Record sinkronisasi = baris outbox: ditulis dalam transaksi yang sama
        // dengan persetujuan, diproses worker dengan lease (next_attempt_at).
        Schema::create('integration_sync_records', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->foreignUlid('integration_sync_batch_id')->constrained('integration_sync_batches')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('environment', 20);
            $table->string('internal_entity', 60);
            $table->string('internal_id', 64);
            $table->string('internal_label', 255)->nullable();
            $table->string('external_entity', 100);
            $table->string('operation_type', 20);
            $table->string('status', 30);
            $table->string('payload_hash', 64)->nullable();
            $table->text('payload')->nullable();
            $table->json('key_payload')->nullable();
            $table->json('validation_errors')->nullable();
            $table->string('idempotency_key', 64);
            $table->string('duplicate_of_id', 26)->nullable();
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->timestampTz('next_attempt_at')->nullable();
            $table->string('last_error_code', 40)->nullable();
            $table->string('last_error_message', 1000)->nullable();
            $table->string('external_id', 150)->nullable();
            $table->json('response_summary')->nullable();
            $table->string('correlation_id', 100)->nullable();
            $table->string('api_version', 40)->nullable();
            $table->timestampTz('sent_at')->nullable();
            $table->timestampTz('accepted_at')->nullable();
            $table->timestampTz('synced_at')->nullable();
            $table->timestampsTz();

            $table->index(['status', 'next_attempt_at']);
            $table->index(['university_id', 'internal_entity', 'internal_id'], 'integration_sync_records_internal_index');
            $table->index(['university_id', 'idempotency_key']);
        });

        Schema::create('integration_external_references', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('environment', 20);
            $table->string('internal_entity', 60);
            $table->string('internal_id', 64);
            $table->string('external_entity', 100);
            $table->string('external_id', 150);
            $table->string('payload_hash', 64)->nullable();
            $table->string('status', 20)->default('active');
            $table->foreignUlid('last_sync_record_id')->nullable()->constrained('integration_sync_records')->nullOnDelete();
            $table->timestampTz('last_synced_at')->nullable();
            $table->timestampTz('verified_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestampsTz();

            $table->unique(['university_id', 'provider_code', 'environment', 'internal_entity', 'internal_id', 'external_entity'], 'integration_external_references_unique');
            $table->index(['provider_code', 'external_id']);
        });

        // Log teknis panggilan provider — hanya ringkasan tersanitasi.
        Schema::create('integration_logs', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->nullable()->constrained('universities')->cascadeOnDelete();
            $table->string('provider_code', 40);
            $table->string('environment', 20)->nullable();
            $table->foreignUlid('integration_sync_record_id')->nullable()->constrained('integration_sync_records')->nullOnDelete();
            $table->string('correlation_id', 100)->nullable();
            $table->string('operation', 100);
            $table->string('http_method', 10)->nullable();
            $table->string('endpoint', 500)->nullable();
            $table->unsignedSmallInteger('status_code')->nullable();
            $table->unsignedInteger('duration_ms')->nullable();
            $table->string('outcome', 20);
            $table->string('error_code', 40)->nullable();
            $table->string('error_message', 1000)->nullable();
            $table->json('request_summary')->nullable();
            $table->json('response_summary')->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['university_id', 'provider_code', 'created_at']);
            $table->index('correlation_id');
        });

        Schema::create('integration_approvals', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->constrained('universities')->cascadeOnDelete();
            $table->foreignUlid('integration_sync_batch_id')->constrained('integration_sync_batches')->cascadeOnDelete();
            $table->string('action', 20);
            $table->foreignUlid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('note', 1000)->nullable();
            $table->timestampTz('created_at')->useCurrent();
        });

        Schema::create('integration_audit_events', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('university_id')->nullable()->constrained('universities')->cascadeOnDelete();
            $table->string('provider_code', 40)->nullable();
            $table->string('event', 60);
            $table->string('subject_type', 60)->nullable();
            $table->string('subject_id', 64)->nullable();
            $table->foreignUlid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->json('context')->nullable();
            $table->string('correlation_id', 100)->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 500)->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['university_id', 'created_at']);
            $table->index(['university_id', 'event']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('integration_audit_events');
        Schema::dropIfExists('integration_approvals');
        Schema::dropIfExists('integration_logs');
        Schema::dropIfExists('integration_external_references');
        Schema::dropIfExists('integration_sync_records');
        Schema::dropIfExists('integration_sync_batches');
        Schema::dropIfExists('integration_reference_values');
        Schema::dropIfExists('integration_value_maps');
        Schema::dropIfExists('integration_mappings');
        Schema::dropIfExists('integration_credentials');
        Schema::dropIfExists('integration_providers');
    }
};
