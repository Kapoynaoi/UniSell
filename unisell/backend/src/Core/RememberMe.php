<?php

declare(strict_types=1);

namespace UniSell\Core;

use UniSell\Repositories\RememberTokenRepository;
use UniSell\Repositories\UserRepository;

/**
 * Week 17 persistent login.
 *
 * The browser keeps `selector:validator`. The database stores the selector and
 * a SHA-256 hash of the validator. If the database leaks, the cookie cannot be
 * replayed. Rotating the token on every use is a production improvement noted
 * in docs/SYLLABUS_COVERAGE.md.
 */
final class RememberMe
{
    public const COOKIE = 'UNISELL_REMEMBER';

    public static function issue(int $userId, RememberTokenRepository $tokens): void
    {
        $selector = bin2hex(random_bytes(12));      // 24 hex characters
        $validator = bin2hex(random_bytes(32));     // 64 hex characters
        $days = Config::int('REMEMBER_DAYS', 30);
        $expires = time() + ($days * 86400);

        $tokens->purgeExpired();
        $tokens->create($userId, $selector, hash('sha256', $validator), gmdate('Y-m-d H:i:s', $expires));

        setcookie(self::COOKIE, $selector . ':' . $validator, [
            'expires' => $expires,
            'path' => '/',
            'secure' => Config::bool('SESSION_SECURE', false),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public static function restore(UserRepository $users, RememberTokenRepository $tokens): ?array
    {
        $raw = $_COOKIE[self::COOKIE] ?? null;
        if (!is_string($raw) || !str_contains($raw, ':')) {
            return null;
        }

        [$selector, $validator] = explode(':', $raw, 2);
        $row = $tokens->findValid($selector, $validator);
        if ($row === null) {
            self::forgetCookie();
            return null;
        }

        $user = $users->find((int) $row['user_id']);
        if ($user === null) {
            $tokens->deleteBySelector($selector);
            self::forgetCookie();
            return null;
        }

        $_SESSION['user_id'] = (int) $user['id'];
        return $user;
    }

    public static function clear(RememberTokenRepository $tokens): void
    {
        $raw = $_COOKIE[self::COOKIE] ?? null;
        if (is_string($raw) && str_contains($raw, ':')) {
            [$selector] = explode(':', $raw, 2);
            $tokens->deleteBySelector($selector);
        }

        self::forgetCookie();
    }

    private static function forgetCookie(): void
    {
        setcookie(self::COOKIE, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => Config::bool('SESSION_SECURE', false),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
}
