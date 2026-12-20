<?php

namespace Modules\Admission\Services\Staff;

use App\Models\User;
use App\Support\Http\Exceptions\ConflictException;
use App\Support\Tenancy\TenantContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Modules\Academic\Models\Faculty;
use Modules\Academic\Models\StudyProgram;
use Modules\Admission\Support\ScopeResolver;
use Modules\AuditLog\Enums\AuditAction;
use Modules\AuditLog\Services\AuditLogService;
use Modules\Auth\Models\UserSession;
use Modules\Tenancy\Enums\MembershipStatus;
use Modules\Tenancy\Enums\MembershipType;
use Modules\Tenancy\Models\UserUniversity;
use Modules\UserManagement\Models\Role;
use Modules\UserManagement\Models\UserRole;
use Modules\UserManagement\Support\PermissionRegistry;
use Throwable;

/**
 * Akun petugas PMB (audit 4.6): buat, ubah role & scope prodi/fakultas,
 * tangguhkan/aktifkan, cabut akses PMB, reset akses — tanpa eskalasi hak.
 *
 * Aturan anti-eskalasi:
 *  1. Hanya role PMB yang dikelola di sini: role sistem `admission_*` dan role
 *     khusus tenant yang seluruh izinnya `pmb_*` (+ `approval_requests.read`).
 *  2. Memberi/mencabut role R hanya boleh bila pelaku memegang SEMUA izin R,
 *     dan scope yang diberikan tidak lebih luas dari scope pelaku untuk
 *     setiap izin itu (pelaku ber-scope prodi tidak bisa memberi grant global).
 *  3. Menangguhkan/mengaktifkan keanggotaan, mengubah nama, dan reset akses
 *     menyentuh akun secara utuh → hanya bila seluruh izin target di tenant
 *     ini ⊆ izin pelaku. super_admin tidak pernah bisa disentuh pelaku biasa.
 *  4. Pelaku tidak dapat mengubah akunnya sendiri dari halaman ini.
 */
class StaffAccountService
{
    public const SCOPE_TYPES = ['study_program', 'faculty'];

    /** Izin non-PMB yang boleh ada pada role khusus PMB. */
    private const ALLOWED_EXTRA_PERMISSIONS = ['approval_requests.read'];

    public function __construct(
        private readonly TenantContext $tenant,
        private readonly PermissionRegistry $registry,
        private readonly ScopeResolver $scopes,
        private readonly AuditLogService $audit,
    ) {}

    /** @return Collection<int, Role> */
    public function manageableRoles(): Collection
    {
        return Role::query()->with('permissions:id,slug')
            ->where(fn (Builder $q) => $q->where(fn (Builder $s) => $s->whereNull('university_id')->where('slug', 'like', 'admission%'))
                ->orWhere('university_id', $this->tenant->universityId()))
            ->orderBy('name')->get()
            ->filter(fn (Role $role) => $role->university_id === null ? str_starts_with($role->slug, 'admission_') : $this->isPmbOnly($role))
            ->values();
    }

    /**
     * Status dapat-diberikan per role untuk pelaku (dipakai UI).
     *
     * @return array{grantable: bool, missing_permissions: array<int, string>, scoped_only: bool}
     */
    public function grantability(User $actor, Role $role): array
    {
        if ($this->isSuperAdmin($actor)) {
            return ['grantable' => true, 'missing_permissions' => [], 'scoped_only' => false];
        }

        $missing = [];
        $scopedOnly = false;

        foreach ($this->permissionSlugs($role) as $permission) {
            if (! $this->registry->userHasPermission($actor, $permission)) {
                $missing[] = $permission;
            } elseif ($this->scopes->programIdsFor($actor, $permission) !== null) {
                $scopedOnly = true;
            }
        }

        return ['grantable' => $missing === [], 'missing_permissions' => $missing, 'scoped_only' => $scopedOnly];
    }

    /**
     * Daftar petugas PMB tenant ini (pemegang minimal satu role PMB).
     *
     * @param  array{search?: ?string, status?: ?string, role_id?: ?string}  $filters
     * @return Builder<User>
     */
    public function query(array $filters): Builder
    {
        $universityId = $this->tenant->universityId();
        $roleIds = $this->manageableRoles()->pluck('id')->all();

        return User::query()
            ->whereIn('id', UserUniversity::query()->select('user_id')->where('university_id', $universityId))
            ->whereIn('id', UserRole::query()->select('user_id')->where('university_id', $universityId)->whereIn('role_id', $roleIds === [] ? ['-'] : $roleIds))
            ->when($filters['search'] ?? null, fn (Builder $q, string $s) => $q->where(fn (Builder $w) => $w->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")))
            ->when($filters['role_id'] ?? null, fn (Builder $q, string $roleId) => $q->whereIn('id', UserRole::query()->select('user_id')->where('university_id', $universityId)->where('role_id', $roleId)))
            ->when($filters['status'] ?? null, fn (Builder $q, string $status) => $q->whereIn('id', UserUniversity::query()->select('user_id')->where('university_id', $universityId)->where('status', $status === 'suspended' ? MembershipStatus::Inactive->value : MembershipStatus::Active->value)))
            ->orderBy('name');
    }

    /** @return array<string, mixed> */
    public function present(User $user, ?User $actor = null): array
    {
        $universityId = $this->tenant->universityId();
        $membership = UserUniversity::query()->where('user_id', $user->getKey())->where('university_id', $universityId)->first();
        $manageable = $this->manageableRoles()->keyBy('id');
        $grants = UserRole::query()->where('user_id', $user->getKey())->where('university_id', $universityId)->get();
        $programs = StudyProgram::query()->whereIn('id', $grants->where('scope_type', 'study_program')->pluck('scope_id'))->pluck('name', 'id');
        $faculties = Faculty::query()->whereIn('id', $grants->where('scope_type', 'faculty')->pluck('scope_id'))->pluck('name', 'id');

        return [
            'id' => $user->getKey(),
            'name' => $user->name,
            'email' => $user->email,
            'status' => $membership?->status === MembershipStatus::Active && $user->is_active ? 'active' : 'suspended',
            'must_change_password' => (bool) $user->must_change_password,
            'roles' => $grants->filter(fn (UserRole $g) => $manageable->has($g->role_id))->map(fn (UserRole $g) => [
                'role_id' => $g->role_id,
                'role' => $manageable[$g->role_id]->name,
                'slug' => $manageable[$g->role_id]->slug,
                'scope_type' => $g->scope_type,
                'scope_id' => $g->scope_id,
                'scope_label' => match ($g->scope_type) {
                    'study_program' => $programs[$g->scope_id] ?? '(prodi tidak ditemukan)',
                    'faculty' => $faculties[$g->scope_id] ?? '(fakultas tidak ditemukan)',
                    default => 'Seluruh universitas',
                },
            ])->values()->all(),
            'other_roles' => $grants->reject(fn (UserRole $g) => $manageable->has($g->role_id))->count(),
            'can_manage_account' => $actor ? $this->canManageAccount($actor, $user) : null,
            'is_self' => $actor?->getKey() === $user->getKey(),
        ];
    }

    /**
     * @param  array{name: string, email: string, roles: array<int, array{role_id: string, scope_type?: ?string, scope_id?: ?string}>}  $data
     * @return array{user: User, existing_user: bool, invite: string}
     */
    public function create(User $actor, array $data): array
    {
        $email = Str::lower(trim($data['email']));
        $grants = $this->normalizeGrants($actor, $data['roles']);

        if (User::withTrashed()->where('email', $email)->whereNotNull('deleted_at')->exists()) {
            throw new ConflictException('Email ini milik akun yang pernah dihapus. Pulihkan melalui administrator sistem.', 'STAFF_ACCOUNT_DELETED');
        }

        $universityId = $this->tenant->universityId();
        $existing = User::query()->where('email', $email)->first();

        if ($existing !== null && $existing->getKey() === $actor->getKey()) {
            throw new AuthorizationException('Anda tidak dapat mengubah akses akun sendiri.');
        }

        if ($existing !== null && $this->pmbGrants($existing)->isNotEmpty()) {
            throw new ConflictException('Akun ini sudah menjadi petugas PMB. Ubah role-nya dari daftar petugas.', 'STAFF_ACCOUNT_EXISTS');
        }

        $user = DB::transaction(function () use ($actor, $data, $email, $grants, $existing, $universityId): User {
            $user = $existing ?? User::query()->create([
                'name' => trim($data['name']),
                'email' => $email,
                // Kata sandi acak yang tidak pernah ditampilkan: petugas menetapkan
                // sendiri lewat tautan undangan (alur reset kata sandi).
                'password' => Str::password(40),
                'is_active' => true,
                'must_change_password' => true,
            ]);

            $membership = UserUniversity::query()->where('user_id', $user->getKey())->where('university_id', $universityId)->first();

            if ($membership === null) {
                UserUniversity::query()->create([
                    'user_id' => $user->getKey(), 'university_id' => $universityId, 'membership_type' => MembershipType::Staff,
                    'status' => MembershipStatus::Active, 'joined_at' => now(),
                    'is_default' => ! UserUniversity::query()->where('user_id', $user->getKey())->exists(),
                ]);
            } elseif ($membership->status !== MembershipStatus::Active) {
                // Keanggotaan nonaktif dihidupkan lagi hanya bila pelaku berwenang atas akun itu.
                $this->assertCanManageAccount($actor, $user);
                $membership->forceFill(['status' => MembershipStatus::Active, 'left_at' => null])->save();
            }

            foreach ($grants as $grant) {
                $this->grant($user, $grant, $actor);
            }

            $this->audit->record($user, AuditAction::Created, [], [
                'pmb_staff' => true, 'existing_user' => $existing !== null, 'roles' => $this->describeGrants($grants),
            ], 'Akun petugas PMB dibuat/ditambahkan');

            return $user;
        });

        $invite = $existing === null ? $this->sendAccessLink($user) : 'not_sent_existing_user';

        return ['user' => $user, 'existing_user' => $existing !== null, 'invite' => $invite];
    }

    /**
     * Ubah nama dan/atau set role PMB (diganti utuh).
     *
     * @param  array{name?: ?string, roles?: ?array<int, array{role_id: string, scope_type?: ?string, scope_id?: ?string}>}  $data
     */
    public function update(User $actor, User $target, array $data, string $reason): User
    {
        $this->assertNotSelf($actor, $target);

        return DB::transaction(function () use ($actor, $target, $data, $reason): User {
            $before = $this->describeGrants($this->pmbGrants($target)->map(fn (UserRole $g) => ['role' => $g->role, 'scope_type' => $g->scope_type, 'scope_id' => $g->scope_id])->all());
            $changes = [];

            if (isset($data['name']) && trim($data['name']) !== $target->name) {
                $this->assertCanManageAccount($actor, $target);

                if (UserUniversity::query()->where('user_id', $target->getKey())->where('university_id', '!=', $this->tenant->universityId())->exists()) {
                    throw new ConflictException('Nama akun yang juga terdaftar di universitas lain hanya dapat diubah pemiliknya.', 'STAFF_MULTI_TENANT');
                }

                $changes['name'] = [$target->name, trim($data['name'])];
                $target->forceFill(['name' => trim($data['name'])])->save();
            }

            if (array_key_exists('roles', $data) && $data['roles'] !== null) {
                $wanted = $this->normalizeGrants($actor, $data['roles']);
                $current = $this->pmbGrants($target);
                $key = fn (?string $roleId, ?string $type, ?string $id) => $roleId.'|'.($type ?? '').'|'.($id ?? '');
                $wantedKeys = collect($wanted)->mapWithKeys(fn ($g) => [$key($g['role']->getKey(), $g['scope_type'], $g['scope_id']) => $g]);
                $currentKeys = $current->mapWithKeys(fn (UserRole $g) => [$key($g->role_id, $g->scope_type, $g->scope_id) => $g]);

                foreach ($currentKeys->diffKeys($wantedKeys) as $grant) {
                    // Mencabut role juga butuh hak atas role itu (mis. admin tidak bisa
                    // mencabut role Pejabat Pengesah yang tidak dapat ia berikan).
                    $this->assertCanGrant($actor, $grant->role, $grant->scope_type, $grant->scope_id);
                    $grant->delete();
                }

                foreach ($wantedKeys->diffKeys($currentKeys) as $grant) {
                    $this->grant($target, $grant, $actor);
                }

                $after = $this->describeGrants($wanted);

                if ($after !== $before) {
                    $changes['roles'] = [$before, $after];
                }
            }

            if ($changes !== []) {
                $this->audit->record($target, AuditAction::Updated,
                    collect($changes)->map(fn ($c) => $c[0])->all(),
                    collect($changes)->map(fn ($c) => $c[1])->all(), $reason);
            }

            return $target->refresh();
        });
    }

    /** Tangguhkan keanggotaan tenant (role tetap tersimpan) & putuskan sesi. */
    public function suspend(User $actor, User $target, string $reason): void
    {
        $this->assertCanManageAccount($actor, $target);
        $membership = $this->membership($target);

        if ($membership->status !== MembershipStatus::Active) {
            throw new ConflictException('Akun sudah ditangguhkan.', 'STAFF_ALREADY_SUSPENDED');
        }

        DB::transaction(function () use ($target, $membership, $reason): void {
            $membership->forceFill(['status' => MembershipStatus::Inactive])->save();
            $this->revokeSessionsIfSingleTenant($target);
            $this->audit->record($target, AuditAction::Updated, ['membership_status' => 'active'], ['membership_status' => 'suspended'], $reason);
        });
    }

    public function activate(User $actor, User $target, string $reason): void
    {
        $this->assertCanManageAccount($actor, $target);
        $membership = $this->membership($target);

        if ($membership->status === MembershipStatus::Active) {
            throw new ConflictException('Akun sudah aktif.', 'STAFF_ALREADY_ACTIVE');
        }

        DB::transaction(function () use ($target, $membership, $reason): void {
            $membership->forceFill(['status' => MembershipStatus::Active, 'left_at' => null])->save();
            $this->audit->record($target, AuditAction::Updated, ['membership_status' => 'suspended'], ['membership_status' => 'active'], $reason);
        });
    }

    /**
     * Cabut seluruh akses PMB (nonaktifkan sebagai petugas PMB). Bila akun
     * tidak punya role lain di tenant ini, keanggotaannya ikut dinonaktifkan.
     */
    public function revokeAccess(User $actor, User $target, string $reason): void
    {
        $this->assertNotSelf($actor, $target);

        DB::transaction(function () use ($actor, $target, $reason): void {
            $grants = $this->pmbGrants($target);

            foreach ($grants as $grant) {
                $this->assertCanGrant($actor, $grant->role, $grant->scope_type, $grant->scope_id);
            }

            $before = $this->describeGrants($grants->map(fn (UserRole $g) => ['role' => $g->role, 'scope_type' => $g->scope_type, 'scope_id' => $g->scope_id])->all());
            $grants->each(fn (UserRole $g) => $g->delete());
            $membershipClosed = false;

            if (! UserRole::query()->where('user_id', $target->getKey())->where('university_id', $this->tenant->universityId())->exists()) {
                $membership = $this->membership($target);
                $membership->forceFill(['status' => MembershipStatus::Inactive, 'left_at' => now()])->save();
                $this->revokeSessionsIfSingleTenant($target);
                $membershipClosed = true;
            }

            $this->audit->record($target, AuditAction::Updated, ['roles' => $before], ['roles' => [], 'membership_closed' => $membershipClosed], $reason);
        });
    }

    /** Kirim tautan atur ulang kata sandi & putuskan sesi aktif. */
    public function resetAccess(User $actor, User $target, string $reason): string
    {
        $this->assertCanManageAccount($actor, $target);
        $this->revokeSessionsIfSingleTenant($target);
        $target->forceFill(['must_change_password' => true])->save();
        $result = $this->sendAccessLink($target);
        $this->audit->recordAction($target, AuditAction::Updated, ['access_reset' => true, 'link' => $result], $reason);

        return $result;
    }

    public function canManageAccount(User $actor, User $target): bool
    {
        try {
            $this->assertCanManageAccount($actor, $target);

            return true;
        } catch (AuthorizationException) {
            return false;
        }
    }

    // ------------------------------------------------------------------ internal

    /**
     * @param  array<int, array{role_id: string, scope_type?: ?string, scope_id?: ?string}>  $rows
     * @return array<int, array{role: Role, scope_type: ?string, scope_id: ?string}>
     */
    private function normalizeGrants(User $actor, array $rows): array
    {
        $roles = $this->manageableRoles()->keyBy('id');
        $grants = [];
        $seen = [];

        foreach (array_values($rows) as $i => $row) {
            $role = $roles->get($row['role_id'] ?? '');

            if ($role === null) {
                throw ValidationException::withMessages(["roles.{$i}.role_id" => 'Role ini tidak dapat dikelola dari PMB.']);
            }

            $scopeType = $row['scope_type'] ?? null;
            $scopeId = $scopeType === null ? null : ($row['scope_id'] ?? null);

            if ($scopeType !== null && ! in_array($scopeType, self::SCOPE_TYPES, true)) {
                throw ValidationException::withMessages(["roles.{$i}.scope_type" => 'Jenis scope tidak dikenal.']);
            }

            if ($scopeType === 'study_program' && ! StudyProgram::query()->whereKey($scopeId)->exists()) {
                throw ValidationException::withMessages(["roles.{$i}.scope_id" => 'Program studi tidak ditemukan di universitas ini.']);
            }

            if ($scopeType === 'faculty' && ! Faculty::query()->whereKey($scopeId)->exists()) {
                throw ValidationException::withMessages(["roles.{$i}.scope_id" => 'Fakultas tidak ditemukan di universitas ini.']);
            }

            $this->assertCanGrant($actor, $role, $scopeType, $scopeId);
            $dedupe = $role->getKey().'|'.$scopeType.'|'.$scopeId;

            if (! isset($seen[$dedupe])) {
                $seen[$dedupe] = true;
                $grants[] = ['role' => $role, 'scope_type' => $scopeType, 'scope_id' => $scopeId];
            }
        }

        return $grants;
    }

    private function assertCanGrant(User $actor, Role $role, ?string $scopeType, ?string $scopeId): void
    {
        if ($this->isSuperAdmin($actor)) {
            return;
        }

        $requested = match ($scopeType) {
            null => null,
            'study_program' => [(string) $scopeId],
            'faculty' => StudyProgram::query()->where('faculty_id', $scopeId)->pluck('id')->map(fn ($id) => (string) $id)->all(),
            default => [],
        };

        foreach ($this->permissionSlugs($role) as $permission) {
            if (! $this->registry->userHasPermission($actor, $permission)) {
                throw new AuthorizationException("Anda tidak dapat memberi/mencabut role {$role->name}: Anda sendiri tidak memiliki izin {$permission}.");
            }

            $allowed = $this->scopes->programIdsFor($actor, $permission);

            if ($allowed === null) {
                continue;
            }

            if ($requested === null || $requested === [] || array_diff($requested, $allowed) !== []) {
                throw new AuthorizationException("Scope role {$role->name} melebihi scope Anda sendiri untuk izin {$permission}.");
            }
        }
    }

    private function assertCanManageAccount(User $actor, User $target): void
    {
        $this->assertNotSelf($actor, $target);

        if ($this->isSuperAdmin($actor)) {
            return;
        }

        if ($this->isSuperAdmin($target)) {
            throw new AuthorizationException('Akun super admin tidak dapat dikelola dari PMB.');
        }

        $missing = array_values(array_filter($this->registry->permissionsForUser($target), fn (string $p) => ! $this->registry->userHasPermission($actor, $p)));

        if ($missing !== []) {
            throw new AuthorizationException('Akun ini memiliki hak di luar hak Anda ('.implode(', ', array_slice($missing, 0, 3)).(count($missing) > 3 ? ', …' : '').'). Anda hanya dapat mengelola role PMB-nya.');
        }
    }

    private function assertNotSelf(User $actor, User $target): void
    {
        if ($actor->getKey() === $target->getKey()) {
            throw new AuthorizationException('Anda tidak dapat mengubah akses akun sendiri.');
        }
    }

    /** @param  array{role: Role, scope_type: ?string, scope_id: ?string}  $grant */
    private function grant(User $user, array $grant, User $actor): void
    {
        $exists = UserRole::query()->where('user_id', $user->getKey())->where('role_id', $grant['role']->getKey())
            ->where('university_id', $this->tenant->universityId())->where('scope_type', $grant['scope_type'])->where('scope_id', $grant['scope_id'])->exists();

        if (! $exists) {
            // Dibuat per baris (bukan insert massal) agar event UserRole membersihkan cache izin.
            UserRole::query()->create([
                'user_id' => $user->getKey(), 'role_id' => $grant['role']->getKey(), 'university_id' => $this->tenant->universityId(),
                'scope_type' => $grant['scope_type'], 'scope_id' => $grant['scope_id'], 'assigned_by' => $actor->getKey(), 'assigned_at' => now(),
            ]);
        }
    }

    /** @return Collection<int, UserRole> */
    private function pmbGrants(User $user): Collection
    {
        $roleIds = $this->manageableRoles()->pluck('id')->all();

        return UserRole::query()->with('role')->where('user_id', $user->getKey())->where('university_id', $this->tenant->universityId())
            ->whereIn('role_id', $roleIds === [] ? ['-'] : $roleIds)->get();
    }

    private function membership(User $user): UserUniversity
    {
        $membership = UserUniversity::query()->where('user_id', $user->getKey())->where('university_id', $this->tenant->universityId())->first();

        if ($membership === null) {
            throw new ConflictException('Akun ini tidak terdaftar pada universitas ini.', 'STAFF_NOT_MEMBER');
        }

        return $membership;
    }

    /**
     * Token Sanctum berlaku lintas tenant: hanya dicabut bila akun tidak aktif
     * di tenant lain (bila aktif di tenant lain, penangguhan keanggotaan sudah
     * memblokir akses ke tenant ini lewat EnsureUniversityAccessMiddleware).
     */
    private function revokeSessionsIfSingleTenant(User $user): void
    {
        $activeElsewhere = UserUniversity::query()->where('user_id', $user->getKey())
            ->where('university_id', '!=', $this->tenant->universityId())->where('status', MembershipStatus::Active)->exists();

        if (! $activeElsewhere) {
            UserSession::query()->where('user_id', $user->getKey())->whereNull('revoked_at')
                ->update(['revoked_at' => now(), 'revoked_by' => auth()->id()]);
            $user->tokens()->delete();
        }
    }

    private function sendAccessLink(User $user): string
    {
        try {
            return match (Password::broker()->sendResetLink(['email' => $user->email])) {
                Password::RESET_LINK_SENT => 'sent',
                Password::RESET_THROTTLED => 'throttled',
                default => 'failed',
            };
        } catch (Throwable $e) {
            report($e);

            return 'failed';
        }
    }

    private function isPmbOnly(Role $role): bool
    {
        $slugs = $this->permissionSlugs($role);

        return $slugs !== [] && collect($slugs)->every(fn (string $p) => str_starts_with($p, 'pmb_') || in_array($p, self::ALLOWED_EXTRA_PERMISSIONS, true));
    }

    /** @return array<int, string> */
    private function permissionSlugs(Role $role): array
    {
        return $role->loadMissing('permissions:id,slug')->permissions->pluck('slug')->all();
    }

    private function isSuperAdmin(User $user): bool
    {
        return $this->registry->userHasRole($user, 'super_admin');
    }

    /**
     * @param  array<int, array{role: Role, scope_type: ?string, scope_id: ?string}>  $grants
     * @return array<int, string>
     */
    private function describeGrants(array $grants): array
    {
        $list = array_map(fn ($g) => $g['role']->slug.($g['scope_type'] ? "@{$g['scope_type']}:{$g['scope_id']}" : ''), $grants);
        sort($list);

        return $list;
    }
}
