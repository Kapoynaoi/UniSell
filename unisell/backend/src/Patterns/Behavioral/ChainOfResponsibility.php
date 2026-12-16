<?php

declare(strict_types=1);

namespace UniSell\Patterns\Behavioral\ChainOfResponsibility;

use UniSell\Core\Config;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Patterns\Behavioral\Strategy\AuthManager;

/**
 * BEHAVIORAL PATTERN — CHAIN OF RESPONSIBILITY
 * ============================================================================
 * Every API request walks the same chain:
 *   rate limit -> API key -> authentication -> controller
 * A handler can return a response to stop the chain, or pass control on.
 */
abstract class RequestHandler
{
    private ?RequestHandler $next = null;

    public function setNext(RequestHandler $next): RequestHandler
    {
        $this->next = $next;
        return $next;
    }

    public function handle(Request $request): ?Response
    {
        $response = $this->process($request);
        if ($response instanceof Response) {
            return $response;
        }

        return $this->next?->handle($request);
    }

    abstract protected function process(Request $request): ?Response;
}

/**
 * Sliding one-minute window per IP, stored in storage/rate so it also works
 * for clients that do not keep cookies.
 */
final class RateLimitHandler extends RequestHandler
{
    protected function process(Request $request): ?Response
    {
        if (!Config::bool('RATE_LIMIT_ENABLED', true)) {
            return null;
        }

        $limit = Config::int('RATE_LIMIT_PER_MINUTE', 120);
        if ($limit <= 0) {
            return null;
        }

        $dir = __DIR__ . '/../../../storage/rate';
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        $file = $dir . '/' . md5($request->ip) . '.json';
        $now = time();
        $hits = [];

        if (is_file($file)) {
            $decoded = json_decode((string) file_get_contents($file), true);
            if (is_array($decoded)) {
                $hits = array_values(array_filter($decoded, static fn ($stamp): bool => is_int($stamp) && $stamp > $now - 60));
            }
        }

        if (count($hits) >= $limit) {
            return Response::error('Too many requests. Try again in a minute.', 429);
        }

        $hits[] = $now;
        @file_put_contents($file, (string) json_encode($hits), LOCK_EX);

        return null;
    }
}

/**
 * Week 11: a shared API key protects the whole surface. Health and docs stay
 * open so a monitoring tool or the instructor can check the API is alive.
 */
final class ApiKeyHandler extends RequestHandler
{
    protected function process(Request $request): ?Response
    {
        if (!Config::bool('REQUIRE_API_KEY', false)) {
            return null;
        }

        if (in_array($request->path, ['/health', '/api/health', '/docs', '/api/docs'], true)) {
            return null;
        }

        $expected = Config::string('API_KEY', '');
        if ($expected === '') {
            return null;
        }

        $provided = $request->apiKey();
        if (!is_string($provided) || !hash_equals($expected, $provided)) {
            return Response::error('A valid X-API-Key header is required.', 401);
        }

        return null;
    }
}

/**
 * Resolves the signed-in student from the session or a Bearer token. The
 * router decides whether a route actually requires the user.
 */
final class AuthHandler extends RequestHandler
{
    public function __construct(private readonly AuthManager $auth)
    {
    }

    protected function process(Request $request): ?Response
    {
        $request->user = $this->auth->resolve($request);
        return null;
    }
}
