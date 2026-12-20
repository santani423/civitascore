<?php

namespace Modules\Integration\Support;

/**
 * Sanitasi semua data yang keluar dari Integration Layer ke log, audit,
 * respons API, atau UI:
 * - rahasia (password, token, secret, api key, Authorization) → "[REDACTED]"
 * - data pribadi (NIK, NISN, NPWP, nama ibu, kontak, alamat, tanggal lahir) → tersamar "****1234"
 * - string mirip JWT/Bearer di mana pun → "[REDACTED]"
 * Rekursif, dengan batas kedalaman & panjang supaya log tidak membengkak.
 */
final class LogSanitizer
{
    public const REDACTED = '[REDACTED]';

    /** Kunci rahasia (pencocokan tanpa memedulikan huruf besar, juga sebagai sufiks/prefiks). */
    private const SECRET_PATTERNS = ['password', 'passwd', 'secret', 'token', 'api_key', 'apikey', 'authorization', 'id_pengguna', 'client_secret', 'private_key', 'cookie'];

    /** Kunci data pribadi (dicocokkan persis setelah lowercase). */
    private const PII_KEYS = [
        'nik', 'nik_ayah', 'nik_ibu', 'nisn', 'npwp', 'nomor_kps', 'passport_number', 'nama_ibu_kandung', 'mother_name',
        'email', 'handphone', 'telepon', 'phone', 'jalan', 'rt', 'rw', 'dusun', 'address', 'address_line',
        'tanggal_lahir', 'tanggal_lahir_ayah', 'tanggal_lahir_ibu', 'tanggal_lahir_wali', 'birth_date', 'tanggal_lahir_mahasiswa',
        'bank_account_number', 'kode_pos', 'postal_code',
    ];

    private const MAX_DEPTH = 6;

    private const MAX_STRING = 500;

    private const MAX_ITEMS = 50;

    /**
     * @param  array<array-key, mixed>  $data
     * @return array<array-key, mixed>
     */
    public static function sanitize(array $data, int $depth = 0): array
    {
        if ($depth >= self::MAX_DEPTH) {
            return ['_truncated' => true];
        }

        $result = [];
        $count = 0;

        foreach ($data as $key => $value) {
            if (++$count > self::MAX_ITEMS) {
                $result['_truncated_items'] = count($data) - self::MAX_ITEMS;
                break;
            }

            $result[$key] = self::sanitizeValue(is_string($key) ? $key : null, $value, $depth);
        }

        return $result;
    }

    public static function sanitizeValue(?string $key, mixed $value, int $depth = 0): mixed
    {
        if ($key !== null && self::isSecretKey($key)) {
            return $value === null || $value === '' ? $value : self::REDACTED;
        }

        if (is_array($value)) {
            return self::sanitize($value, $depth + 1);
        }

        if ($key !== null && self::isPiiKey($key)) {
            return self::mask($value);
        }

        if (is_string($value)) {
            return self::scrubString($value);
        }

        return $value;
    }

    public static function isSecretKey(string $key): bool
    {
        $key = strtolower($key);

        foreach (self::SECRET_PATTERNS as $pattern) {
            if (str_contains($key, $pattern)) {
                return true;
            }
        }

        return false;
    }

    public static function isPiiKey(string $key): bool
    {
        return in_array(strtolower($key), self::PII_KEYS, true);
    }

    public static function mask(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        $value = (string) $value;
        $visible = mb_strlen($value) > 6 ? mb_substr($value, -2) : '';

        return '****'.$visible;
    }

    /** Menghapus token/Bearer/JWT dari teks bebas (mis. pesan galat provider). */
    public static function scrubString(string $value): string
    {
        $value = (string) preg_replace('/Bearer\s+[A-Za-z0-9\-._~+\/]+=*/i', 'Bearer '.self::REDACTED, $value);
        $value = (string) preg_replace('/eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+(\.[A-Za-z0-9_\-]+)?/', self::REDACTED, $value);
        $value = (string) preg_replace('/("?(password|token|secret|api_key)"?\s*[:=]\s*)"?[^",\s}]+"?/i', '$1"'.self::REDACTED.'"', $value);

        return mb_strlen($value) > self::MAX_STRING ? mb_substr($value, 0, self::MAX_STRING).'…' : $value;
    }
}
