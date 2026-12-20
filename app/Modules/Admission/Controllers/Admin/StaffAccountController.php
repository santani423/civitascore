<?php

namespace Modules\Admission\Controllers\Admin;

use App\Models\User;
use App\Support\Http\ApiResponse;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Modules\Academic\Models\Faculty;
use Modules\Academic\Models\StudyProgram;
use Modules\Admission\Services\Staff\StaffAccountService;
use Modules\Tenancy\Models\UserUniversity;
use Modules\UserManagement\Models\Role;

/**
 * Akun petugas PMB (audit 4.6). Semua aturan anti-eskalasi ada di
 * {@see StaffAccountService}; controller hanya memvalidasi bentuk input dan
 * memastikan akun yang disentuh adalah anggota tenant aktif.
 */
class StaffAccountController extends AdminController
{
    public function __construct(private readonly StaffAccountService $staff, private readonly TenantContext $tenant) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(['active', 'suspended'])],
            'role_id' => ['nullable', 'string', 'size:26'],
        ]);
        $actor = $this->user($request);

        return $this->paginate($this->staff->query($filters), $request, fn (User $u) => $this->staff->present($u, $actor));
    }

    /** Role PMB yang dapat dikelola + apakah pelaku boleh memberikannya, serta pilihan scope. */
    public function options(Request $request): JsonResponse
    {
        $actor = $this->user($request);

        return ApiResponse::success([
            'roles' => $this->staff->manageableRoles()->map(fn (Role $role) => [
                'id' => $role->getKey(),
                'name' => $role->name,
                'slug' => $role->slug,
                'is_system' => $role->university_id === null,
                'permissions' => $role->permissions->pluck('slug')->values(),
                ...$this->staff->grantability($actor, $role),
            ])->values(),
            'study_programs' => StudyProgram::query()->orderBy('name')->get(['id', 'name', 'faculty_id']),
            'faculties' => Faculty::query()->orderBy('name')->get(['id', 'name']),
        ]);
    }

    public function show(Request $request, string $user): JsonResponse
    {
        return ApiResponse::success($this->staff->present($this->member($user), $this->user($request)));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'email' => ['required', 'email:rfc', 'max:190'],
            ...$this->roleRules(required: true),
        ]);
        $result = $this->staff->create($this->user($request), $data);

        return ApiResponse::success([
            ...$this->staff->present($result['user'], $this->user($request)),
            'existing_user' => $result['existing_user'],
            'invite' => $result['invite'],
        ], $result['existing_user'] ? 'Akun yang sudah ada ditambahkan sebagai petugas PMB.' : 'Akun petugas dibuat. Tautan untuk menetapkan kata sandi dikirim ke email.', status: 201);
    }

    public function update(Request $request, string $user): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:150'],
            ...$this->roleRules(required: false),
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ]);
        $target = $this->staff->update($this->user($request), $this->member($user), $data, $data['reason']);

        return ApiResponse::success($this->staff->present($target, $this->user($request)), 'Akun petugas diperbarui.');
    }

    public function suspend(Request $request, string $user): JsonResponse
    {
        $this->staff->suspend($this->user($request), $target = $this->member($user), $this->reason($request));

        return ApiResponse::success($this->staff->present($target, $this->user($request)), 'Akun petugas ditangguhkan.');
    }

    public function activate(Request $request, string $user): JsonResponse
    {
        $this->staff->activate($this->user($request), $target = $this->member($user), $this->reason($request));

        return ApiResponse::success($this->staff->present($target, $this->user($request)), 'Akun petugas diaktifkan kembali.');
    }

    public function revokeAccess(Request $request, string $user): JsonResponse
    {
        $this->staff->revokeAccess($this->user($request), $this->member($user), $this->reason($request));

        return ApiResponse::success(message: 'Seluruh akses PMB akun ini dicabut.');
    }

    public function resetAccess(Request $request, string $user): JsonResponse
    {
        $result = $this->staff->resetAccess($this->user($request), $this->member($user), $this->reason($request));

        return ApiResponse::success(['link' => $result], match ($result) {
            'sent' => 'Sesi akun diputus dan tautan atur ulang kata sandi dikirim.',
            'throttled' => 'Sesi akun diputus. Tautan baru saja dikirim; coba kirim ulang beberapa menit lagi.',
            default => 'Sesi akun diputus, tetapi tautan gagal dikirim. Periksa konfigurasi email (lihat kesiapan sistem).',
        });
    }

    /** Hanya anggota tenant ini yang dapat dibuka; ID akun tenant lain → 404. */
    private function member(string $id): User
    {
        return User::query()->whereKey($id)
            ->whereIn('id', UserUniversity::query()->select('user_id')->where('university_id', $this->tenant->universityId()))
            ->firstOrFail();
    }

    private function reason(Request $request): string
    {
        return $request->validate(['reason' => ['required', 'string', 'min:5', 'max:500']])['reason'];
    }

    /** @return array<string, array<int, mixed>> */
    private function roleRules(bool $required): array
    {
        return [
            'roles' => [$required ? 'required' : 'sometimes', 'array', 'min:1', 'max:20'],
            'roles.*.role_id' => ['required', 'string', 'size:26'],
            'roles.*.scope_type' => ['nullable', Rule::in(StaffAccountService::SCOPE_TYPES)],
            'roles.*.scope_id' => ['nullable', 'required_with:roles.*.scope_type', 'string', 'size:26'],
        ];
    }
}
