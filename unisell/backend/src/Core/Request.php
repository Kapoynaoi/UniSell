<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * Immutable-ish wrapper around the incoming HTTP request.
 */
final class Request
{
    /** @var array<string, string> */
    public array $headers = [];

    /** @var array<string, string> */
    public array $routeParams = [];

    /** @var array<string, mixed>|null */
    public ?array $user = null;

    public bool $requiresAuth = false;

    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        public readonly array $body,
        public readonly string $ip,
    ) {
    }

    public static function fromGlobals(): self
    {
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $uri = $_SERVER['REQUEST_URI'] ?? '/';
        $path = parse_url($uri, PHP_URL_PATH);
        $path = is_string($path) ? rawurldecode($path) : '/';
        $path = '/' . trim($path, '/');
        if ($path === '/') {
            $path = '/';
        }

        $headers = [];
        foreach (self::readHeaders() as $name => $value) {
            $headers[strtolower($name)] = $value;
        }

        $body = [];
        $contentType = $headers['content-type'] ?? '';
        if (str_contains(strtolower($contentType), 'application/json')) {
            $raw = file_get_contents('php://input') ?: '';
            if (trim($raw) !== '') {
                $decoded = json_decode($raw, true);
                if (!is_array($decoded)) {
                    throw new HttpException(400, 'Invalid JSON body.');
                }
                $body = $decoded;
            }
        } elseif (!empty($_POST)) {
            $body = $_POST;
        }

        $request = new self(
            $method,
            $path,
            $_GET,
            $body,
            $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1',
        );
        $request->headers = $headers;

        return $request;
    }

    /** @return array<string, string> */
    private static function readHeaders(): array
    {
        if (function_exists('getallheaders')) {
            $headers = getallheaders();
            if (is_array($headers)) {
                return $headers;
            }
        }

        $headers = [];
        foreach ($_SERVER as $key => $value) {
            if (str_starts_with($key, 'HTTP_')) {
                $name = str_replace('_', '-', substr($key, 5));
                $headers[$name] = (string) $value;
            }
        }

        if (isset($_SERVER['CONTENT_TYPE'])) {
            $headers['Content-Type'] = (string) $_SERVER['CONTENT_TYPE'];
        }

        return $headers;
    }

    public function header(string $name): ?string
    {
        return $this->headers[strtolower($name)] ?? null;
    }

    public function bearerToken(): ?string
    {
        $authorization = $this->header('authorization');
        if ($authorization !== null && preg_match('/^Bearer\s+(.+)$/i', $authorization, $matches)) {
            return trim($matches[1]);
        }

        return null;
    }

    public function apiKey(): ?string
    {
        return $this->header('x-api-key') ?? ($_GET['api_key'] ?? null);
    }

    public function query(string $key, mixed $default = null): mixed
    {
        return $this->query[$key] ?? $default;
    }

    public function input(string $key, mixed $default = null): mixed
    {
        if (array_key_exists($key, $this->body)) {
            return $this->body[$key];
        }

        return $this->query[$key] ?? $default;
    }

    public function userId(): ?int
    {
        return isset($this->user['id']) ? (int) $this->user['id'] : null;
    }

    public function requireUser(): array
    {
        if ($this->user === null) {
            throw new HttpException(401, 'Sign in to continue.');
        }

        if (!(bool) ($this->user['isActive'] ?? true)) {
            throw new HttpException(403, 'This account has been deactivated.');
        }

        return $this->user;
    }

    public function requireAdmin(): array
    {
        $user = $this->requireUser();
        if (($user['role'] ?? 'student') !== 'admin') {
            throw new HttpException(403, 'Administrator access is required.');
        }

        return $user;
    }
}
