<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * Stateless HMAC bearer token (Week 11).
 *
 * Format: base64url(payload).base64url(hmac_sha256(payload, APP_SECRET))
 */
final class Token
{
    public static function issue(int $userId, ?int $ttl = null): string
    {
        $ttl ??= Config::int('TOKEN_TTL', 86400);
        $payload = self::base64UrlEncode((string) json_encode([
            'sub' => $userId,
            'iat' => time(),
            'exp' => time() + $ttl,
            'jti' => bin2hex(random_bytes(8)),
        ]));

        $signature = hash_hmac('sha256', $payload, Config::string('APP_SECRET', 'unisell-dev-secret'), true);

        return $payload . '.' . self::base64UrlEncode($signature);
    }

    public static function verify(string $token): ?int
    {
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }

        [$payload, $signature] = $parts;
        $expected = self::base64UrlEncode(
            hash_hmac('sha256', $payload, Config::string('APP_SECRET', 'unisell-dev-secret'), true),
        );

        if (!hash_equals($expected, $signature)) {
            return null;
        }

        $decoded = json_decode(self::base64UrlDecode($payload), true);
        if (!is_array($decoded) || !isset($decoded['sub'], $decoded['exp'])) {
            return null;
        }

        if ((int) $decoded['exp'] < time()) {
            return null;
        }

        return (int) $decoded['sub'];
    }

    private static function base64UrlEncode(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private static function base64UrlDecode(string $value): string
    {
        $padding = strlen($value) % 4;
        if ($padding > 0) {
            $value .= str_repeat('=', 4 - $padding);
        }

        $decoded = base64_decode(strtr($value, '-_', '+/'), true);
        return $decoded === false ? '' : $decoded;
    }
}
