<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * CSRF helpers for the server-rendered admin forms (Week 17).
 */
final class Csrf
{
    public static function token(): string
    {
        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }

        return (string) $_SESSION['csrf_token'];
    }

    public static function validate(?string $token): void
    {
        $expected = $_SESSION['csrf_token'] ?? null;
        if (!is_string($expected) || !is_string($token) || !hash_equals($expected, $token)) {
            throw new HttpException(419, 'Your form expired. Refresh the page and try again.');
        }
    }

    public static function field(): string
    {
        return '<input type="hidden" name="_csrf" value="' . htmlspecialchars(self::token(), ENT_QUOTES, 'UTF-8') . '">';
    }
}
