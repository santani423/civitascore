<?php

namespace Modules\Integration\Enums;

/** Klasifikasi privasi field (UU 27/2022 PDP; docs/integrasi/13). */
enum PrivacyClass: string
{
    case PublicData = 'public';
    case Internal = 'internal';
    case Personal = 'personal';
    case Sensitive = 'sensitive';

    public function label(): string
    {
        return match ($this) {
            self::PublicData => 'Publik',
            self::Internal => 'Internal',
            self::Personal => 'Data pribadi',
            self::Sensitive => 'Data pribadi sensitif/identitas',
        };
    }

    /** @return array<int, array{value: string, label: string}> */
    public static function options(): array
    {
        return array_map(fn (self $case) => ['value' => $case->value, 'label' => $case->label()], self::cases());
    }
}
