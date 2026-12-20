<?php

namespace Modules\UserManagement\Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Collection;
use Modules\UserManagement\Enums\PermissionAction;
use Modules\UserManagement\Enums\PermissionScope;
use Modules\UserManagement\Models\Permission;
use Modules\UserManagement\Models\Role;
use Modules\UserManagement\Support\PermissionRegistry;

/**
 * Seeds permissions yang digunakan oleh middleware dan policy Phase 1.
 *
 * Role:
 * - super_admin: memiliki seluruh permission.
 * - staff: role dasar tanpa permission.
 */
class RolePermissionSeeder extends Seeder
{
    /**
     * @var array<string, array<int, PermissionAction>>
     */
    private const PERMISSION_MAP = [
        'roles' => [
            PermissionAction::Create,
            PermissionAction::Read,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        'permissions' => [
            PermissionAction::Create,
            PermissionAction::Read,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        'user_roles' => [
            PermissionAction::Create,
            PermissionAction::Read,
            PermissionAction::Delete,
        ],
        'audit_logs' => [
            PermissionAction::Read,
        ],
        'system_settings' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'feature_flags' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'file_uploads' => [
            PermissionAction::Read,
            PermissionAction::Delete,
        ],
        'notification_templates' => [
            PermissionAction::Create,
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'notification_channels' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'approval_workflows' => [
            PermissionAction::Create,
            PermissionAction::Read,
            PermissionAction::Delete,
        ],
        'approval_requests' => [
            PermissionAction::Read,
        ],
        'users' => [
            PermissionAction::Read,
        ],
        'platform_universities' => [
            PermissionAction::Create,
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'platform_statistics' => [
            PermissionAction::Read,
        ],
        'tenant_profile' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'platform_modules' => [
            PermissionAction::Update,
        ],
        'platform_billing' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'platform_security' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'support_sessions' => [
            PermissionAction::Create,
            PermissionAction::Read,
        ],
        'platform_master_data' => [
            PermissionAction::Update,
        ],
        'platform_maintenance' => [
            PermissionAction::Update,
        ],
        'students' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        'lecturers' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        // Self-service "Profil Saya" dosen — resource terpisah dari
        // lecturers.* (data induk yang dikelola SDM) supaya memberikannya ke
        // role lecturer tidak pernah membuka akses ke data dosen lain;
        // kepemilikan dicek lewat lecturers.user_id di LecturerProfileController.
        'lecturer_profile' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'employees' => [
            PermissionAction::Read,
        ],
        'study_programs' => [
            PermissionAction::Read,
        ],
        // classes.update = Bagian Akademik mengelola kelas mana pun (jadwal,
        // dosen pengampu, materi/tugas) — dosen cukup lewat kepemilikan kelas.
        'classes' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'invoices' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Export,
        ],
        'curriculums' => [
            PermissionAction::Read,
        ],
        'courses' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'krs' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Approve,
        ],
        // Dosen wali menyetujui/menolak KRS mahasiswa perwaliannya sendiri
        // (dicek object-level lewat students.academic_advisor_id) — terpisah
        // dari krs.approve milik Bagian Akademik (semua mahasiswa).
        'krs_advising' => [
            PermissionAction::Read,
            PermissionAction::Approve,
        ],
        // Layanan mandiri Portal Mahasiswa — selalu dibatasi ke data milik
        // akun yang login ($user->student), tidak pernah membuka data
        // mahasiswa lain (pola sama dengan exam_participation di bawah).
        'student_portal' => [
            PermissionAction::Read,
            PermissionAction::Update,
        ],
        'krs_self_service' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        'student_requests' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        // Perkuliahan: materi & tugas dikelola dosen pengampu kelasnya
        // sendiri (atau Bagian Akademik lewat classes.update).
        'course_materials' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        'assignments' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        // create = mahasiswa mengumpulkan tugasnya sendiri; read/update =
        // dosen pengampu melihat & menilai pengumpulan di kelasnya.
        'assignment_submissions' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        'academic_calendar' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        'grades' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        'attendance' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        'exams' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
            PermissionAction::Publish,
        ],
        'exam_attempts' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        // Resource terpisah dari exam_attempts (yang dipakai dosen/pengawas
        // merekam atas nama KrsItem manapun) — exam_participation khusus
        // self-service mahasiswa mengerjakan ujiannya sendiri, diberikan
        // hanya ke role student (lihat OrganizationalRoleSeeder) dan tetap
        // dibatasi kepemilikan KrsItem di object-level lewat
        // ExamParticipationPolicy, bukan cuma permission slug ini.
        'exam_participation' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
        ],
        'question_bank' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        'scholarships' => [
            PermissionAction::Read,
        ],
        'theses' => [
            PermissionAction::Read,
        ],
        'internships' => [
            PermissionAction::Read,
        ],
        'books' => [
            PermissionAction::Read,
        ],
        'alumni' => [
            PermissionAction::Read,
        ],
        'announcements' => [
            PermissionAction::Read,
            PermissionAction::Create,
            PermissionAction::Update,
            PermissionAction::Delete,
        ],
        'reports' => [
            PermissionAction::Read,
        ],

        // Modul SDM (app/Modules/HumanResource). Resource diberi prefix
        // hr_ supaya tidak bertabrakan dengan izin menu lama
        // employees.read/lecturers.* milik Modul Akademik.
        'hr_dashboard' => [PermissionAction::Read],
        'hr_employees' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete, PermissionAction::Export],
        'hr_lecturers' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_staff' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_positions' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_transfers' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update],
        'hr_contracts' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_documents' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_leave' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Approve, PermissionAction::Reject],
        'hr_requests' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve, PermissionAction::Reject],
        'hr_training' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_performance' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'hr_reports' => [PermissionAction::Read, PermissionAction::Export],
        'hr_audit' => [PermissionAction::Read],
        // Layanan mandiri pegawai/dosen (Pengajuan Saya) — sengaja terpisah
        // dari izin admin di atas: memberikannya tidak pernah membuka data
        // pegawai lain.
        'hr_self_service' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update],

        // Modul PMB (app/Modules/Admission) — pemetaan nama fungsional
        // docs/pmb/08 §1 ke action standar ada di Modules\Admission\Support\PmbPermission.
        'pmb_config' => [PermissionAction::Read, PermissionAction::Update, PermissionAction::Publish],
        'pmb_fees' => [PermissionAction::Update],
        'pmb_content' => [PermissionAction::Update],
        'pmb_program_profiles' => [PermissionAction::Update],
        'pmb_applications' => [PermissionAction::Read, PermissionAction::Update, PermissionAction::Create],
        'pmb_sensitive' => [PermissionAction::Read],
        'pmb_documents' => [PermissionAction::Read],
        'pmb_verification' => [PermissionAction::Approve, PermissionAction::Update, PermissionAction::Finalize],
        'pmb_payments' => [PermissionAction::Read, PermissionAction::Approve, PermissionAction::Finalize],
        'pmb_refunds' => [PermissionAction::Create, PermissionAction::Approve],
        'pmb_exams' => [PermissionAction::Update],
        'pmb_exam_attendance' => [PermissionAction::Update],
        'pmb_scores' => [PermissionAction::Create, PermissionAction::Import, PermissionAction::Finalize],
        'pmb_selection' => [PermissionAction::Update, PermissionAction::Finalize, PermissionAction::Publish],
        'pmb_results' => [PermissionAction::Approve, PermissionAction::Read, PermissionAction::Update],
        'pmb_waitlist' => [PermissionAction::Update],
        'pmb_reregistration' => [PermissionAction::Read, PermissionAction::Approve, PermissionAction::Update],
        'pmb_conversion' => [PermissionAction::Read, PermissionAction::Update],
        'pmb_nim' => [PermissionAction::Update],
        'pmb_reports' => [PermissionAction::Read, PermissionAction::Export],
        'pmb_communication' => [PermissionAction::Publish, PermissionAction::Update],
        'pmb_audit' => [PermissionAction::Read],
        // One Atma Talent (docs/one-atma-talent/01 §2 D11): konfigurasi versi dan hasil dipisah.
        'pmb_assessments' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete, PermissionAction::Approve, PermissionAction::Publish],
        'pmb_assessment_questions' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'pmb_assessment_results' => [PermissionAction::Read, PermissionAction::Update, PermissionAction::Publish],
        'pmb_assessment_sessions' => [PermissionAction::Read, PermissionAction::Reject],
        'pmb_assessment_audit_logs' => [PermissionAction::Read],
        // Akun petugas PMB (buat, role & scope, status, reset akses) — anti-eskalasi di StaffAccountService.
        'pmb_staff' => [PermissionAction::Read, PermissionAction::Update],

        // Modul KEU — Administrasi Keuangan Mahasiswa (app/Modules/Finance,
        // katalog lengkap Modules\Finance\Support\KeuPermission). `invoices`
        // di atas sudah ada sejak sebelum KEU dan diperluas.
        'finance_dashboard' => [PermissionAction::Read],
        'fee_components' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'fee_rates' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'billing_runs' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Approve],
        'invoice_adjustments' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Approve],
        'installments' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'penalties' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'financial_aid' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'vouchers' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'ukt' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'payment_channels' => [PermissionAction::Read, PermissionAction::Update],
        'payment_transactions' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'cashier_sessions' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Approve],
        'reconciliations' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Finalize],
        'refunds' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Approve, PermissionAction::Finalize],
        'student_deposits' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update],
        'finance_clearance' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'finance_reports' => [PermissionAction::Read, PermissionAction::Export],
        'finance_settings' => [PermissionAction::Read, PermissionAction::Update],
        // Layanan mandiri keuangan mahasiswa — selalu di-resolve dari $user->student.
        'student_finance' => [PermissionAction::Read, PermissionAction::Create],
        // Cekal SIAKAD (A.8): baca status untuk BAAK.
        'academic_blocks' => [PermissionAction::Read],

        // Integration Center — integrasi sistem pendidikan nasional
        // (app/Modules/Integration, katalog Modules\Integration\Support\IntegrationPermission).
        // Kredensial provider hanya untuk role Integration Admin.
        'integration_providers' => [PermissionAction::Read, PermissionAction::Update],
        'integration_credentials' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Delete],
        'integration_mappings' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'integration_sync' => [PermissionAction::Read, PermissionAction::Create, PermissionAction::Update, PermissionAction::Approve],
        'integration_audit' => [PermissionAction::Read],
    ];

    public function run(): void
    {
        $permissions = $this->seedPermissions();

        $superAdmin = Role::query()->updateOrCreate(
            [
                'slug' => 'super_admin',
                'university_id' => null,
            ],
            [
                'name' => 'Super Admin',
                'description' => 'Akses penuh ke seluruh sistem.',
                'is_system' => true,
            ],
        );

        $superAdmin->permissions()->sync(
            $permissions->pluck('id')->all(),
        );

        Role::query()->updateOrCreate(
            [
                'slug' => 'staff',
                'university_id' => null,
            ],
            [
                'name' => 'Staff',
                'description' => 'Baseline minimal untuk pengguna terautentikasi tanpa privilese khusus.',
                'is_system' => true,
            ],
        );

        PermissionRegistry::flushAll();
    }

    /**
     * Membuat atau memperbarui seluruh permission sistem.
     *
     * @return Collection<int, Permission>
     */
    private function seedPermissions(): Collection
    {
        $permissions = collect();

        foreach (self::PERMISSION_MAP as $resource => $actions) {
            foreach ($actions as $action) {
                $permission = Permission::query()->updateOrCreate(
                    [
                        'slug' => Permission::slugFor($resource, $action),
                    ],
                    [
                        'name' => sprintf(
                            '%s %s',
                            ucfirst($action->value),
                            str_replace('_', ' ', $resource),
                        ),
                        'scope' => PermissionScope::Data,
                        'action' => $action,
                        'resource' => $resource,
                        'is_system' => true,
                    ],
                );

                $permissions->push($permission);
            }
        }

        return $permissions;
    }
}
