<?php

namespace Modules\Admission\Support;

use Modules\Admission\Models\DocumentType;

/**
 * Label Bahasa Indonesia untuk kode sistem yang sampai ke layar (bug lama B8):
 * syarat yang belum terpenuhi (`unmet`), target perbaikan (field & dokumen).
 * Kode asli tetap dikirim untuk klien lama dan untuk audit; label hanya
 * tambahan. Nama dokumen diambil dari master jenis dokumen kampus (tenant).
 */
final class CodeLabels
{
    public const FIELDS = CoreFormFields::IDENTITY_LABELS + [
        'primary_education_id' => 'Pendidikan terakhir', 'report_scores' => 'Nilai rapor', 'nisn' => 'NISN',
        'choices' => 'Pilihan program studi', 'guardians' => 'Data orang tua/wali', 'achievements' => 'Prestasi',
        'info_source' => 'Sumber informasi', 'info_source_detail' => 'Detail sumber informasi', 'referral_code' => 'Kode referal',
        'kip_number' => 'Nomor KIP', 'kip_registration_number' => 'Nomor pendaftaran KIP Kuliah',
        'scholarship_interest' => 'Minat beasiswa', 'scholarship_program_code' => 'Program beasiswa',
        // Data daftar ulang (PDDikti).
        'religion' => 'Agama', 'mother_name' => 'Nama ibu kandung', 'residence_type' => 'Jenis tinggal', 'transportation' => 'Alat transportasi',
    ];

    public const UNMET = [
        'PAYMENT_NOT_SATISFIED' => 'Biaya pendaftaran belum lunas',
        'OPEN_DUPLICATE_FLAG' => 'Masih ada indikasi duplikat yang terbuka',
        'DOCUMENT_REVISION_PENDING' => 'Masih ada dokumen yang menunggu perbaikan pendaftar',
        'OFFER_ACCEPTED' => 'Tawaran belum diterima',
        'PDDIKTI_DATA_COMPLETE' => 'Data PDDikti belum lengkap',
        'GUARDIAN_DATA_COMPLETE' => 'Data orang tua/wali belum lengkap',
        'PAYMENT_MINIMUM_MET' => 'Pembayaran minimum daftar ulang belum terpenuhi',
        'NO_OPEN_DUPLICATE_FLAG' => 'Masih ada indikasi duplikat yang terbuka',
        'FINAL_DOCUMENTS_UPLOADED' => 'Dokumen daftar ulang belum lengkap diunggah',
        'FINAL_DOCUMENTS_APPROVED' => 'Dokumen daftar ulang belum disetujui',
        'ORIGINAL_DOCUMENTS_CHECKED' => 'Dokumen asli belum diperiksa',
        'HEALTH_CLEARED' => 'Surat keterangan sehat belum disetujui',
        'ADDITIONAL_FIELDS_COMPLETE' => 'Isian tambahan daftar ulang belum lengkap',
    ];

    /**
     * @param  array<int, mixed>  $codes
     * @return array<string, string> kode jenis dokumen => nama
     */
    public static function documentTypes(array $codes): array
    {
        $codes = array_values(array_unique(array_filter($codes, 'is_string')));

        if ($codes === []) {
            return [];
        }

        // Label tidak boleh menggagalkan respons (mis. tanpa konteks tenant): jatuh ke kode.
        return rescue(fn () => DocumentType::query()->whereIn('code', $codes)->pluck('name', 'code')->all(), [], false);
    }

    /**
     * @param  array<int, string>  $unmet
     * @return array<int, string>
     */
    public static function unmet(array $unmet): array
    {
        $docCodes = [];
        foreach ($unmet as $code) {
            if (is_string($code) && str_starts_with($code, 'DOCUMENT_NOT_APPROVED:')) {
                $docCodes[] = substr($code, strlen('DOCUMENT_NOT_APPROVED:'));
            }
        }
        $docs = self::documentTypes($docCodes);

        return array_map(function ($code) use ($docs): string {
            if (! is_string($code)) {
                return (string) json_encode($code);
            }
            if (str_starts_with($code, 'DOCUMENT_NOT_APPROVED:')) {
                $type = substr($code, strlen('DOCUMENT_NOT_APPROVED:'));

                return 'Dokumen belum disetujui: '.($docs[$type] ?? $type);
            }

            return self::UNMET[$code] ?? $code;
        }, array_values($unmet));
    }

    /**
     * @param  array<string, mixed>|null  $targets  {fields?: string[], documents?: string[]}
     * @param  array<string, string>  $dynamicFieldLabels  kunci field formulir dinamis => label
     * @return array{fields: array<int, array{key: string, label: string}>, documents: array<int, array{code: string, label: string}>}
     */
    public static function revisionTargets(?array $targets, array $dynamicFieldLabels = []): array
    {
        $fields = array_values(array_filter((array) ($targets['fields'] ?? []), 'is_string'));
        $documents = array_values(array_filter((array) ($targets['documents'] ?? []), 'is_string'));
        $docs = self::documentTypes($documents);

        return [
            'fields' => array_map(fn (string $k) => ['key' => $k, 'label' => self::FIELDS[$k] ?? $dynamicFieldLabels[$k] ?? $k], $fields),
            'documents' => array_map(fn (string $c) => ['code' => $c, 'label' => $docs[$c] ?? $c], $documents),
        ];
    }
}
