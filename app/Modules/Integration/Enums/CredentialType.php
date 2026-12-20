<?php

namespace Modules\Integration\Enums;

/**
 * Jenis kredensial provider. Bukan API key internal One Atma — kredensial
 * di sini hanya dipakai backend untuk memanggil provider eksternal.
 */
enum CredentialType: string
{
    case ApiKey = 'API_KEY';
    case AccessToken = 'ACCESS_TOKEN';
    case OauthClient = 'OAUTH_CLIENT';
    case WsUsernamePassword = 'WS_USERNAME_PASSWORD';
    case Institutional = 'INSTITUTIONAL';

    public function label(): string
    {
        return match ($this) {
            self::ApiKey => 'API Key',
            self::AccessToken => 'Access Token',
            self::OauthClient => 'OAuth Client ID / Client Secret',
            self::WsUsernamePassword => 'Username / Password Web Service',
            self::Institutional => 'Kredensial institusi',
        };
    }

    /** @return array<int, string> field rahasia minimum untuk tipe ini */
    public function baseFields(): array
    {
        return match ($this) {
            self::ApiKey => ['api_key'],
            self::AccessToken => ['access_token'],
            self::OauthClient => ['client_id', 'client_secret'],
            self::WsUsernamePassword => ['username', 'password'],
            self::Institutional => ['username', 'password'],
        };
    }
}
