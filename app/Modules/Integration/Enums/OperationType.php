<?php

namespace Modules\Integration\Enums;

/** Jenis operasi provider. `link` = mencocokkan record lokal dengan ID provider tanpa menulis apa pun. */
enum OperationType: string
{
    case Insert = 'insert';
    case Update = 'update';
    case Read = 'read';
    case Link = 'link';

    public function label(): string
    {
        return match ($this) {
            self::Insert => 'Kirim data baru',
            self::Update => 'Perbarui data',
            self::Read => 'Baca data',
            self::Link => 'Pencocokan ID (baca saja)',
        };
    }

    /** Operasi tulis selalu butuh persetujuan sebelum dikirim. */
    public function writes(): bool
    {
        return $this === self::Insert || $this === self::Update;
    }
}
