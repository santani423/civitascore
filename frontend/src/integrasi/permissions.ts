/** Slug permission Integration Center (Modules\Integration\Support\IntegrationPermission). */
export const IP = {
  PROVIDERS_READ: 'integration_providers.read',
  PROVIDERS_UPDATE: 'integration_providers.update',
  CREDENTIALS_READ: 'integration_credentials.read',
  CREDENTIALS_CREATE: 'integration_credentials.create',
  CREDENTIALS_UPDATE: 'integration_credentials.update',
  CREDENTIALS_DELETE: 'integration_credentials.delete',
  MAPPINGS_READ: 'integration_mappings.read',
  MAPPINGS_CREATE: 'integration_mappings.create',
  MAPPINGS_UPDATE: 'integration_mappings.update',
  MAPPINGS_APPROVE: 'integration_mappings.approve',
  SYNC_READ: 'integration_sync.read',
  SYNC_CREATE: 'integration_sync.create',
  SYNC_UPDATE: 'integration_sync.update',
  SYNC_APPROVE: 'integration_sync.approve',
  AUDIT_READ: 'integration_audit.read',
} as const

export const INTEGRATION_READ = [IP.PROVIDERS_READ, IP.MAPPINGS_READ, IP.SYNC_READ]
