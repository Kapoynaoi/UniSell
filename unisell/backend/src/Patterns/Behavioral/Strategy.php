<?php

declare(strict_types=1);

namespace UniSell\Patterns\Behavioral\Strategy;

use UniSell\Core\RememberMe;
use UniSell\Core\Request;
use UniSell\Core\Token;
use UniSell\Repositories\RememberTokenRepository;
use UniSell\Repositories\UserRepository;

/**
 * BEHAVIORAL PATTERN — STRATEGY
 * ============================================================================
 * Two families of algorithms are swappable at runtime:
 *   1. Authentication: PHP session, Bearer token, or both.
 *   2. Listing sort order: newest, price ascending/descending, title.
 */
interface AuthStrategy
{
    public function authenticate(Request $request): ?array;
}

final class SessionAuthStrategy implements AuthStrategy
{
    public function __construct(
        private readonly UserRepository $users,
        private readonly ?RememberTokenRepository $rememberTokens = null,
    ) {
    }

    public function authenticate(Request $request): ?array
    {
        $userId = $_SESSION['user_id'] ?? null;
        if (is_numeric($userId)) {
            $user = $this->users->find((int) $userId);
            if ($user !== null && (bool) ($user['isActive'] ?? true)) {
                return $user;
            }
        }

        // Week 17: restore a persistent login when the session expired but the
        // remember-me cookie is still valid.
        if ($this->rememberTokens !== null) {
            $restored = RememberMe::restore($this->users, $this->rememberTokens);
            if ($restored !== null && (bool) ($restored['isActive'] ?? true)) {
                return $restored;
            }
        }

        return null;
    }
}

final class BearerTokenStrategy implements AuthStrategy
{
    public function __construct(private readonly UserRepository $users)
    {
    }

    public function authenticate(Request $request): ?array
    {
        $token = $request->bearerToken();
        if ($token === null) {
            return null;
        }

        $userId = Token::verify($token);
        if ($userId === null) {
            return null;
        }

        $user = $this->users->find($userId);
        if ($user === null || !(bool) ($user['isActive'] ?? true)) {
            return null;
        }

        return $user;
    }
}

/**
 * Tries each strategy in order and returns the first signed-in student.
 */
final class AuthManager
{
    /** @param array<int, AuthStrategy> $strategies */
    public function __construct(private readonly array $strategies)
    {
    }

    public function resolve(Request $request): ?array
    {
        foreach ($this->strategies as $strategy) {
            $user = $strategy->authenticate($request);
            if ($user !== null) {
                return $user;
            }
        }

        return null;
    }
}

interface ListingSortStrategy
{
    public function orderBy(): string;
}

final class NewestSortStrategy implements ListingSortStrategy
{
    public function orderBy(): string
    {
        return 'l.created_at DESC, l.id DESC';
    }
}

final class PriceAscSortStrategy implements ListingSortStrategy
{
    public function orderBy(): string
    {
        return 'l.price ASC, l.id DESC';
    }
}

final class PriceDescSortStrategy implements ListingSortStrategy
{
    public function orderBy(): string
    {
        return 'l.price DESC, l.id DESC';
    }
}

final class TitleAscSortStrategy implements ListingSortStrategy
{
    public function orderBy(): string
    {
        return 'l.title ASC, l.id DESC';
    }
}

final class ListingSortFactory
{
    public static function make(?string $sort): ListingSortStrategy
    {
        return match ($sort) {
            'price_asc' => new PriceAscSortStrategy(),
            'price_desc' => new PriceDescSortStrategy(),
            'title_asc' => new TitleAscSortStrategy(),
            default => new NewestSortStrategy(),
        };
    }
}
