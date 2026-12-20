export interface Paginated<T> {
  data: T[]
  meta: { current_page: number; per_page: number; total: number; last_page: number }
}

export interface Option {
  value: string
  label: string
}

export interface DocLink {
  title: string
  url: string
  official: boolean
}

export interface Capability {
  internal_entity: string
  external_entity: string
  operation_type: 'insert' | 'update' | 'read' | 'link'
  verification: 'DOCUMENTED' | 'NEEDS_VERIFICATION' | 'RESEARCH_REQUIRED'
  verification_label: string
  verified_for_production: boolean
  external_id_field: string | null
  key_fields: string[]
  label: string
  source: string
}

export interface Provider {
  id: string
  code: string
  name: string
  agency: string | null
  category: string | null
  description: string | null
  has_adapter: boolean
  is_mock: boolean
  environment: 'sandbox' | 'production'
  environment_label: string
  api_version: string | null
  access_status: string
  access_status_label: string
  connection_status: string
  connection_status_label: string
  is_enabled: boolean
  last_health_check_at: string | null
  last_health_status: string | null
  last_health_message: string | null
  last_successful_sync_at: string | null
  last_verified: string
}

export interface MaskedCredential {
  id: string
  environment: string
  credential_type: string
  credential_type_label: string
  label: string | null
  version: number
  status: 'active' | 'rotated' | 'revoked'
  status_label: string
  fields: Record<string, { set: boolean; hint: string }>
  has_token: boolean
  token_expires_at: string | null
  expires_at: string | null
  is_expired: boolean
  last_used_at: string | null
  created_at: string | null
  revoked_at: string | null
  revoke_reason: string | null
}

export interface MappingSummary {
  id: string
  provider_code: string
  internal_entity: string
  external_entity: string
  operation_type: string
  version: number
  status: 'draft' | 'active' | 'retired'
  status_label: string
  api_version: string | null
  field_count: number
  capability_label: string | null
  verification: string | null
  activated_at: string | null
  updated_at: string | null
}

export interface MappingRule {
  internal_field: string | null
  external_field: string
  data_type?: string | null
  required?: boolean
  transform?: string | null
  reference_code?: string | null
  validation?: string | null
  source_of_truth?: string | null
  privacy?: string | null
  description?: string | null
}

export interface MappingDetail extends MappingSummary {
  external_id_field: string | null
  key_fields: string[]
  fields: MappingRule[]
  notes: string | null
  source_reference: string | null
  internal_fields: Record<string, { label: string; type: string; privacy: string }>
  filters: string[]
  versions: MappingSummary[]
}

export interface ProviderDetail extends Provider {
  sandbox_base_url: string | null
  production_base_url: string | null
  access_note: string | null
  timeout_seconds: number
  retry_max_attempts: number
  retry_backoff_seconds: number[] | null
  rate_limit_per_minute: number
  token_ttl_minutes: number | null
  scopes: string[]
  permission_note: string | null
  provider_owner: string | null
  settings: Record<string, unknown>
  configured_status: string
  active_credentials: Record<string, boolean>
  credentials?: MaskedCredential[]
  mappings: MappingSummary[]
  catalog: {
    default_api_version: string | null
    credential_types: Option[]
    credential_fields: string[]
    environments: Record<string, { base_url: string | null; note: string }>
    sandbox_only: boolean
    allows_private_http: boolean
    protocol: Record<string, unknown> | null
    capabilities: Capability[]
    reference_sets: string[]
    docs: DocLink[]
    access_requirements: string[]
    checklist: string[]
  }
}

export interface Batch {
  id: string
  provider_code: string
  provider_name: string
  environment: string
  internal_entity: string
  external_entity: string
  operation_type: string
  writes: boolean
  mapping_id: string | null
  mapping_version: number | null
  api_version: string | null
  trigger: string
  status: string
  status_label: string
  correlation_id: string
  selection: Record<string, unknown>
  total_records: number
  valid_records: number
  invalid_records: number
  skipped_records: number
  synced_records: number
  failed_records: number
  created_by: string | null
  created_by_id: string | null
  approved_by: string | null
  decision_note: string | null
  created_at: string | null
  submitted_at: string | null
  approved_at: string | null
  completed_at: string | null
  can_approve?: boolean
  status_counts?: Record<string, number>
  approvals?: Array<{ action: string; actor: string | null; note: string | null; created_at: string | null }>
}

export interface SyncRecord {
  id: string
  batch_id: string
  provider_code: string
  environment: string
  internal_entity: string
  internal_id: string
  internal_label: string | null
  external_entity: string
  operation_type: string
  status: string
  status_label: string
  retryable: boolean
  payload_hash: string | null
  payload: Record<string, unknown> | null
  key: Record<string, unknown> | null
  validation_errors: Record<string, string[]> | null
  duplicate_of_id: string | null
  attempts: number
  next_attempt_at: string | null
  last_error_code: string | null
  last_error_message: string | null
  external_id: string | null
  response_summary: Record<string, unknown> | null
  correlation_id: string | null
  api_version: string | null
  sent_at: string | null
  accepted_at: string | null
  synced_at: string | null
  updated_at: string | null
  batch?: Batch | null
  logs?: CallLog[]
}

export interface CallLog {
  id: string
  provider_code: string
  environment: string
  sync_record_id: string | null
  correlation_id: string | null
  operation: string
  http_method: string | null
  endpoint: string | null
  status_code: number | null
  duration_ms: number | null
  outcome: string
  error_code: string | null
  error_message: string | null
  request_summary: Record<string, unknown> | null
  response_summary: Record<string, unknown> | null
  created_at: string | null
}

export interface AuditEvent {
  id: string
  provider_code: string | null
  event: string
  subject_type: string | null
  subject_id: string | null
  actor: string | null
  context: Record<string, unknown> | null
  correlation_id: string | null
  ip_address: string | null
  created_at: string | null
}

export interface ExternalRef {
  id: string
  provider_code: string
  environment: string
  internal_entity: string
  internal_id: string
  external_entity: string
  external_id: string
  status: string
  last_synced_at: string | null
  verified_at: string | null
  note: string | null
}

export interface Overview {
  providers: Provider[]
  record_status_counts: Record<string, number>
  pending_approvals: number
  open_errors: number
  active_mappings: number
  draft_mappings: number
  recent_batches: Batch[]
  enums: { sync_status: Option[]; access_status: Option[]; environments: Option[] }
}

export interface EntityCatalog {
  entities: Array<{ entity: string; label: string; module: string; filters: string[]; fields: Record<string, { label: string; type: string; privacy: string }> }>
  transforms: Record<string, string>
  validation_rules: string[]
  data_types: string[]
  privacy_classes: Option[]
  filter_options: Record<string, Option[]>
}

export interface CodeSetSummary {
  code_set: string
  operation: string | null
  value_field: string | null
  source: string
  internal_source: string | null
  pullable: boolean
  reference_count: number
  mapped_count: number
}

export interface CodeSetDetail {
  code_set: string
  source: string | null
  internal_values: Option[]
  external_values: Array<{ value: string; label: string | null; fetched_at?: string | null }>
  maps: Array<{ id: string; internal_value: string; external_value: string; external_label: string | null; is_active: boolean; notes: string | null }>
}

export interface PreviewResult {
  total_matching: number
  sampled: number
  valid_in_sample: number
  invalid_in_sample: number
  environment: string
  mapping_version: number
  mapping_status: string
  rows: Array<{
    internal_id: string
    label: string
    valid: boolean
    errors: Record<string, string[]>
    payload: Record<string, unknown>
    key: Record<string, unknown>
    payload_hash: string
    state: string
    state_message: string | null
  }>
}

export interface Reconciliation {
  checked: number
  in_sync: number
  stale: number
  orphan: number
  restored: number
  skipped_no_mapping: number
  accepted_unverified: number
  needs_review: number
  failed: number
  retry_wait: number
  remote_verification: string
  environment: string
  ran_at: string
}

export interface DictionaryResult {
  operation: string
  available: boolean
  columns: string[]
  mapped_not_in_provider: string[]
  provider_not_mapped: string[]
  note: string | null
}
