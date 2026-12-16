<?php

declare(strict_types=1);

namespace UniSell\Core;

use UniSell\Patterns\Behavioral\ChainOfResponsibility\RequestHandler;

/**
 * Tiny router. Routes are also reachable with an /api prefix so the mobile app
 * can keep using http://host:3001/listings while the docs use /api/listings.
 */
final class Router
{
    /** @var array<int, array{method: string, regex: string, handler: callable, auth: bool}> */
    private array $routes = [];

    private ?RequestHandler $middleware = null;

    public function middleware(RequestHandler $middleware): void
    {
        $this->middleware = $middleware;
    }

    public function add(string $method, string $pattern, callable $handler, bool $requiresAuth = false): void
    {
        $regex = preg_replace_callback(
            '/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/',
            static fn (array $matches): string => '(?P<' . $matches[1] . '>[^/]+)',
            $pattern,
        );

        $this->routes[] = [
            'method' => strtoupper($method),
            'regex' => '#^' . $regex . '$#',
            'handler' => $handler,
            'auth' => $requiresAuth,
        ];
    }

    public function dispatch(Request $request): Response
    {
        $path = $this->normalizePath($request->path);
        $allowed = [];

        foreach ($this->routes as $route) {
            if (!preg_match($route['regex'], $path, $matches)) {
                continue;
            }

            if ($route['method'] !== $request->method && !($request->method === 'HEAD' && $route['method'] === 'GET')) {
                $allowed[] = $route['method'];
                continue;
            }

            $params = [];
            foreach ($matches as $key => $value) {
                if (is_string($key)) {
                    $params[$key] = $value;
                }
            }

            $request->routeParams = $params;
            $request->requiresAuth = $route['auth'];

            if ($this->middleware !== null) {
                $early = $this->middleware->handle($request);
                if ($early instanceof Response) {
                    return $early;
                }
            }

            if ($request->requiresAuth && $request->user === null) {
                return Response::error('Sign in to continue.', 401);
            }

            try {
                // Controllers take the request plus scalar route parameters
                // (for example `/listings/{id}` -> show(Request, int $id)).
                $arguments = array_merge([$request], array_values($params));
                $result = call_user_func_array($route['handler'], $arguments);
                return $result instanceof Response ? $result : Response::json($result);
            } catch (HttpException $exception) {
                return Response::error($exception->getMessage(), $exception->status());
            }
        }

        if ($allowed !== []) {
            return Response::error('Method not allowed.', 405, ['allowed' => array_values(array_unique($allowed))]);
        }

        return Response::error('Endpoint not found: ' . $request->method . ' ' . $request->path, 404);
    }

    private function normalizePath(string $path): string
    {
        if ($path === '/api') {
            return '/';
        }

        if (str_starts_with($path, '/api/')) {
            return substr($path, 4);
        }

        return $path;
    }
}
