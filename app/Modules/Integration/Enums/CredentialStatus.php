<?php

namespace Modules\Integration\Enums;

enum CredentialStatus: string
{
    case Active = 'active';
    case Rotated = 'rotated';
    case Revoked = 'revoked';

    public function label(): string
    {
        return match ($this) {
            self::Active => 'Aktif',
            self::Rotated => 'Digantikan (rotasi)',
            self::Revoked => 'Dicabut',
        };
    }
}
