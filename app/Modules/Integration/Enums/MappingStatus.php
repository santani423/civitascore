<?php

namespace Modules\Integration\Enums;

enum MappingStatus: string
{
    case Draft = 'draft';
    case Active = 'active';
    case Retired = 'retired';

    public function label(): string
    {
        return match ($this) {
            self::Draft => 'Draf',
            self::Active => 'Aktif',
            self::Retired => 'Dipensiunkan',
        };
    }
}
