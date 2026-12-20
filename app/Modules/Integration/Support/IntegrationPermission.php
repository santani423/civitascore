<?php

namespace Modules\Integration\Support;

/**
 * Katalog permission Integration Layer (format `resource.action`, dipakai
 * route middleware, RolePermissionSeeder, OrganizationalRoleSeeder, dan
 * frontend integrasi/permissions.ts). Kredensial hanya untuk role
 * `integration_administrator` — tidak diberikan ke role lain mana pun.
 */
final class IntegrationPermission
{
    public const PROVIDERS_READ = 'integration_providers.read';

    public const PROVIDERS_UPDATE = 'integration_providers.update';

    public const CREDENTIALS_READ = 'integration_credentials.read';

    public const CREDENTIALS_CREATE = 'integration_credentials.create';

    public const CREDENTIALS_UPDATE = 'integration_credentials.update';

    public const CREDENTIALS_DELETE = 'integration_credentials.delete';

    public const MAPPINGS_READ = 'integration_mappings.read';

    public const MAPPINGS_CREATE = 'integration_mappings.create';

    public const MAPPINGS_UPDATE = 'integration_mappings.update';

    public const MAPPINGS_APPROVE = 'integration_mappings.approve';

    public const SYNC_READ = 'integration_sync.read';

    public const SYNC_CREATE = 'integration_sync.create';

    public const SYNC_UPDATE = 'integration_sync.update';

    public const SYNC_APPROVE = 'integration_sync.approve';

    public const AUDIT_READ = 'integration_audit.read';

    /** @var array<string, array<int, string>> */
    public const MAP = [
        'integration_providers' => ['read', 'update'],
        'integration_credentials' => ['read', 'create', 'update', 'delete'],
        'integration_mappings' => ['read', 'create', 'update', 'approve'],
        'integration_sync' => ['read', 'create', 'update', 'approve'],
        'integration_audit' => ['read'],
    ];

    /** @return array<int, string> */
    public static function all(): array
    {
        $slugs = [];

        foreach (self::MAP as $resource => $actions) {
            foreach ($actions as $action) {
                $slugs[] = "{$resource}.{$action}";
            }
        }

        return $slugs;
    }

    /**
     * Pemberian per role (OrganizationalRoleSeeder). Pemisahan tugas:
     * operator membuat batch (sync.create), Integration Admin/pimpinan
     * menyetujui (sync.approve), kredensial hanya Integration Admin.
     *
     * @return array<string, array<int, string>>
     */
    public static function roles(): array
    {
        $read = [self::PROVIDERS_READ, self::MAPPINGS_READ, self::SYNC_READ];

        return [
            'integration_administrator' => self::all(),
            'university_owner' => [...$read, self::SYNC_APPROVE, self::AUDIT_READ],
            'university_administrator' => [...$read, self::AUDIT_READ],
            'academic_administrator' => [...$read, self::SYNC_CREATE],
            'hr_administrator' => [...$read, self::SYNC_CREATE],
            'auditor' => [...$read, self::AUDIT_READ],
        ];
    }
}
