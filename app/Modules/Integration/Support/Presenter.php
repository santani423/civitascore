<?php

namespace Modules\Integration\Support;

use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\CredentialType;
use Modules\Integration\Models\IntegrationAuditEvent;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationLog;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationSyncBatch;
use Modules\Integration\Models\IntegrationSyncRecord;

/** Bentuk respons API Integration Center. Tidak pernah memuat rahasia/token/payload mentah. */
final class Presenter
{
    /** Kunci pengaturan yang boleh diubah lewat API (lihat docs/integrasi/08). */
    public const SETTING_KEYS = ['id_perguruan_tinggi', 'id_sp', 'auth_token_path', 'health_check_nidn', 'private_hosts', 'max_batch_size', 'verified_capabilities', 'simulate'];

    /** @return array<string, mixed> */
    public static function provider(IntegrationProvider $provider, bool $detail = false): array
    {
        $catalog = ProviderCatalog::find($provider->code) ?? [];
        $settings = array_intersect_key((array) ($provider->settings ?? []), array_flip([...self::SETTING_KEYS, 'last_reconciliation']));

        $data = [
            'id' => $provider->id,
            'code' => $provider->code,
            'name' => $catalog['name'] ?? $provider->code,
            'agency' => $catalog['agency'] ?? null,
            'category' => $catalog['category'] ?? null,
            'description' => $catalog['description'] ?? null,
            'has_adapter' => ($catalog['adapter'] ?? null) !== null,
            'is_mock' => $provider->code === 'mock',
            'environment' => $provider->environment->value,
            'environment_label' => $provider->environment->label(),
            'api_version' => $provider->api_version,
            'access_status' => $provider->access_status->value,
            'access_status_label' => $provider->access_status->label(),
            'connection_status' => $provider->connection_status->value,
            'connection_status_label' => $provider->connection_status->label(),
            'is_enabled' => $provider->is_enabled,
            'last_health_check_at' => $provider->last_health_check_at?->toIso8601String(),
            'last_health_status' => $provider->last_health_status,
            'last_health_message' => $provider->last_health_message,
            'last_successful_sync_at' => $provider->last_successful_sync_at?->toIso8601String(),
            'last_verified' => ProviderCatalog::LAST_VERIFIED,
        ];

        if (! $detail) {
            return $data;
        }

        return [
            ...$data,
            'sandbox_base_url' => $provider->sandbox_base_url,
            'production_base_url' => $provider->production_base_url,
            'access_note' => $provider->access_note,
            'timeout_seconds' => $provider->timeout_seconds,
            'retry_max_attempts' => $provider->retry_max_attempts,
            'retry_backoff_seconds' => $provider->retry_backoff_seconds,
            'rate_limit_per_minute' => $provider->rate_limit_per_minute,
            'token_ttl_minutes' => $provider->token_ttl_minutes,
            'scopes' => $provider->scopes ?? [],
            'permission_note' => $provider->permission_note,
            'provider_owner' => $provider->provider_owner,
            'integration_admin_id' => $provider->integration_admin_id,
            'settings' => $settings,
            'catalog' => [
                'default_api_version' => $catalog['api_version'] ?? null,
                'credential_types' => array_map(fn (CredentialType $t) => ['value' => $t->value, 'label' => $t->label()], $catalog['credential_types'] ?? []),
                'credential_fields' => $catalog['credential_fields'] ?? [],
                'environments' => $catalog['environments'] ?? [],
                'sandbox_only' => $catalog['sandbox_only'] ?? false,
                'allows_private_http' => $catalog['allows_private_http'] ?? false,
                'protocol' => $catalog['protocol'] ?? null,
                'capabilities' => array_map(fn (array $c) => [
                    ...$c,
                    'operation_type' => $c['operation_type']->value,
                    'verification' => $c['verification']->value,
                    'verification_label' => $c['verification']->label(),
                    'verified_for_production' => in_array($c['external_entity'], (array) $provider->setting('verified_capabilities', []), true),
                ], $catalog['capabilities'] ?? []),
                'reference_sets' => array_keys($catalog['reference_sets'] ?? []),
                'docs' => $catalog['docs'] ?? [],
                'access_requirements' => $catalog['access_requirements'] ?? [],
                'checklist' => $catalog['checklist'] ?? [],
            ],
        ];
    }

    /** @return array<string, mixed> */
    public static function mapping(IntegrationMapping $mapping, bool $detail = false): array
    {
        $capability = ProviderCatalog::capability($mapping->provider_code, $mapping->internal_entity, $mapping->external_entity);
        $data = [
            'id' => $mapping->id,
            'provider_code' => $mapping->provider_code,
            'internal_entity' => $mapping->internal_entity,
            'external_entity' => $mapping->external_entity,
            'operation_type' => $mapping->operation_type->value,
            'version' => $mapping->version,
            'status' => $mapping->status->value,
            'status_label' => $mapping->status->label(),
            'api_version' => $mapping->api_version,
            'field_count' => count((array) $mapping->fields),
            'capability_label' => $capability['label'] ?? null,
            'verification' => isset($capability['verification']) ? $capability['verification']->value : null,
            'activated_at' => $mapping->activated_at?->toIso8601String(),
            'updated_at' => $mapping->updated_at?->toIso8601String(),
        ];

        return $detail ? [
            ...$data,
            'external_id_field' => $mapping->external_id_field,
            'key_fields' => $mapping->key_fields ?? [],
            'fields' => $mapping->fields ?? [],
            'notes' => $mapping->notes,
            'source_reference' => $mapping->source_reference,
            'created_by' => $mapping->created_by,
            'activated_by' => $mapping->activated_by,
        ] : $data;
    }

    /** @return array<string, mixed> */
    public static function batch(IntegrationSyncBatch $batch): array
    {
        return [
            'id' => $batch->id,
            'provider_code' => $batch->provider_code,
            'provider_name' => ProviderCatalog::find($batch->provider_code)['name'] ?? $batch->provider_code,
            'environment' => $batch->environment->value,
            'internal_entity' => $batch->internal_entity,
            'external_entity' => $batch->external_entity,
            'operation_type' => $batch->operation_type->value,
            'writes' => $batch->operation_type->writes(),
            'mapping_id' => $batch->integration_mapping_id,
            'mapping_version' => $batch->mapping_version,
            'api_version' => $batch->api_version,
            'trigger' => $batch->trigger,
            'status' => $batch->status->value,
            'status_label' => $batch->status->label(),
            'correlation_id' => $batch->correlation_id,
            'selection' => $batch->selection ?? [],
            'total_records' => $batch->total_records,
            'valid_records' => $batch->valid_records,
            'invalid_records' => $batch->invalid_records,
            'skipped_records' => $batch->skipped_records,
            'synced_records' => $batch->synced_records,
            'failed_records' => $batch->failed_records,
            'created_by' => $batch->creator?->name,
            'created_by_id' => $batch->created_by,
            'approved_by' => $batch->approver?->name,
            'decision_note' => $batch->decision_note,
            'created_at' => $batch->created_at?->toIso8601String(),
            'submitted_at' => $batch->submitted_at?->toIso8601String(),
            'approved_at' => $batch->approved_at?->toIso8601String(),
            'completed_at' => $batch->completed_at?->toIso8601String(),
        ];
    }

    /**
     * @param  array<string, mixed>|null  $maskedPayload
     * @return array<string, mixed>
     */
    public static function record(IntegrationSyncRecord $record, ?array $maskedPayload = null, ?array $maskedKey = null): array
    {
        return [
            'id' => $record->id,
            'batch_id' => $record->integration_sync_batch_id,
            'provider_code' => $record->provider_code,
            'environment' => $record->environment->value,
            'internal_entity' => $record->internal_entity,
            'internal_id' => $record->internal_id,
            'internal_label' => $record->internal_label,
            'external_entity' => $record->external_entity,
            'operation_type' => $record->operation_type->value,
            'status' => $record->status->value,
            'status_label' => $record->status->label(),
            'retryable' => in_array($record->status->value, ['RETRY_WAIT', 'FAILED_AUTH', 'NEEDS_MANUAL_REVIEW', 'REJECTED'], true),
            'payload_hash' => $record->payload_hash,
            'payload' => $maskedPayload,
            'key' => $maskedKey,
            'validation_errors' => $record->validation_errors,
            'duplicate_of_id' => $record->duplicate_of_id,
            'attempts' => $record->attempts,
            'next_attempt_at' => $record->next_attempt_at?->toIso8601String(),
            'last_error_code' => $record->last_error_code,
            'last_error_message' => $record->last_error_message,
            'external_id' => $record->external_id,
            'response_summary' => $record->response_summary,
            'correlation_id' => $record->correlation_id,
            'api_version' => $record->api_version,
            'sent_at' => $record->sent_at?->toIso8601String(),
            'accepted_at' => $record->accepted_at?->toIso8601String(),
            'synced_at' => $record->synced_at?->toIso8601String(),
            'updated_at' => $record->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    public static function log(IntegrationLog $log): array
    {
        return [
            'id' => $log->id,
            'provider_code' => $log->provider_code,
            'environment' => $log->environment,
            'sync_record_id' => $log->integration_sync_record_id,
            'correlation_id' => $log->correlation_id,
            'operation' => $log->operation,
            'http_method' => $log->http_method,
            'endpoint' => $log->endpoint,
            'status_code' => $log->status_code,
            'duration_ms' => $log->duration_ms,
            'outcome' => $log->outcome,
            'error_code' => $log->error_code,
            'error_message' => $log->error_message,
            'request_summary' => $log->request_summary,
            'response_summary' => $log->response_summary,
            'created_at' => $log->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    public static function audit(IntegrationAuditEvent $event): array
    {
        return [
            'id' => $event->id,
            'provider_code' => $event->provider_code,
            'event' => $event->event,
            'subject_type' => $event->subject_type,
            'subject_id' => $event->subject_id,
            'actor' => $event->actor?->name,
            'actor_id' => $event->actor_id,
            'context' => $event->context,
            'correlation_id' => $event->correlation_id,
            'ip_address' => $event->ip_address,
            'created_at' => $event->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    public static function reference(IntegrationExternalReference $ref): array
    {
        return [
            'id' => $ref->id,
            'provider_code' => $ref->provider_code,
            'environment' => $ref->environment->value,
            'internal_entity' => $ref->internal_entity,
            'internal_id' => $ref->internal_id,
            'external_entity' => $ref->external_entity,
            'external_id' => $ref->external_id,
            'status' => $ref->status,
            'last_synced_at' => $ref->last_synced_at?->toIso8601String(),
            'verified_at' => $ref->verified_at?->toIso8601String(),
            'note' => $ref->metadata['reconciliation_note'] ?? null,
        ];
    }
}
