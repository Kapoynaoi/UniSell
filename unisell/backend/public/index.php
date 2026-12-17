<?php

declare(strict_types=1);

/**
 * UniSell API front controller.
 *
 * Run from the project root:
 *   php -S 0.0.0.0:3001 -t backend/public backend/public/index.php
 *
 * Every /api/* route is also available without the prefix, so the existing
 * React Native client (which calls /listings, /users, ...) works unchanged.
 */

if (PHP_SAPI === 'cli-server') {
    $requested = __DIR__ . (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
    if (is_file($requested)) {
        return false;
    }
}

require_once __DIR__ . '/../bootstrap.php';

use UniSell\Controllers\AdminController;
use UniSell\Controllers\AuthController;
use UniSell\Controllers\CategoryController;
use UniSell\Controllers\ChatController;
use UniSell\Controllers\ListingController;
use UniSell\Controllers\NotificationController;
use UniSell\Controllers\ReportController;
use UniSell\Controllers\ReservationController;
use UniSell\Controllers\ReviewController;
use UniSell\Controllers\UserController;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Router;
use UniSell\Patterns\Behavioral\ChainOfResponsibility\ApiKeyHandler;
use UniSell\Patterns\Behavioral\ChainOfResponsibility\AuthHandler;
use UniSell\Patterns\Behavioral\ChainOfResponsibility\RateLimitHandler;
use UniSell\Support\Container;

$container = new Container();

$admin = new AdminController($container);
$auth = new AuthController($container);
$users = new UserController($container);
$listings = new ListingController($container);
$reservations = new ReservationController($container);
$chats = new ChatController($container);
$notifications = new NotificationController($container);
$reviews = new ReviewController($container);
$categories = new CategoryController($container);
$reports = new ReportController($container);

$router = new Router();

$rateLimit = new RateLimitHandler();
$apiKey = new ApiKeyHandler();
$authHandler = new AuthHandler($container->auth);
$rateLimit->setNext($apiKey)->setNext($authHandler);
$router->middleware($rateLimit);

// ---------------------------------------------------------------------------
// Health + docs
// ---------------------------------------------------------------------------
$router->add('GET', '/health', static fn (): Response => Response::json([
    'status' => 'ok',
    'service' => 'unisell-api',
    'time' => gmdate('c'),
]));

$router->add('GET', '/docs', static function (): Response {
    $path = __DIR__ . '/../openapi.yaml';
    if (is_file($path)) {
        return Response::text((string) file_get_contents($path), 'application/yaml; charset=utf-8');
    }

    return Response::json(['message' => 'API documentation is being generated.']);
});

// ---------------------------------------------------------------------------
// Auth (Weeks 11, 17) + Google OAuth 2.0 & Admin RBAC
// ---------------------------------------------------------------------------
$router->add('GET', '/auth/google/config', [$auth, 'googleConfig']);
$router->add('POST', '/auth/google', [$auth, 'googleLogin']);
$router->add('POST', '/auth/signup', [$auth, 'signup']);
$router->add('POST', '/auth/login', [$auth, 'login']);
$router->add('POST', '/auth/logout', [$auth, 'logout']);
$router->add('GET', '/auth/me', [$auth, 'me'], true);
$router->add('PATCH', '/auth/profile', [$auth, 'updateProfile'], true);
$router->add('POST', '/auth/password', [$auth, 'changePassword'], true);

$router->add('GET', '/admin/auth/status', [$auth, 'adminAuthStatus']);
$router->add('POST', '/admin/auth/setup', [$auth, 'adminSetup']);
$router->add('POST', '/admin/auth/login', [$auth, 'adminLogin']);
$router->add('POST', '/admin/auth/google', [$auth, 'adminGoogleLogin']);
$router->add('GET', '/admin/auth/me', [$auth, 'adminMe'], true);
$router->add('POST', '/admin/auth/logout', [$auth, 'adminLogout'], true);

$router->add('GET', '/admin/overview', [$admin, 'overview'], true);
$router->add('GET', '/admin/students', [$admin, 'students'], true);
$router->add('PATCH', '/admin/students/{id}/status', [$admin, 'updateStudentStatus'], true);
$router->add('GET', '/admin/listings', [$admin, 'listings'], true);
$router->add('PATCH', '/admin/listings/{id}/status', [$admin, 'updateListingStatus'], true);
$router->add('DELETE', '/admin/listings/{id}', [$admin, 'removeListing'], true);
$router->add('GET', '/admin/allowlist', [$admin, 'allowlist'], true);
$router->add('POST', '/admin/allowlist', [$admin, 'addAllowlist'], true);
$router->add('DELETE', '/admin/allowlist/{id}', [$admin, 'removeAllowlist'], true);

// Compatibility with the app's existing /users calls.
$router->add('GET', '/users', [$users, 'index']);
$router->add('GET', '/users/{id}', [$users, 'show']);
$router->add('PATCH', '/users/{id}', [$users, 'update'], true);
$router->add('POST', '/users', [$auth, 'signup']);

// ---------------------------------------------------------------------------
// Listings (Weeks 8-10)
// ---------------------------------------------------------------------------
$router->add('GET', '/listings', [$listings, 'index']);
$router->add('GET', '/listings/{id}', [$listings, 'show']);
$router->add('POST', '/listings', [$listings, 'store'], true);
$router->add('PATCH', '/listings/{id}', [$listings, 'update'], true);
$router->add('DELETE', '/listings/{id}', [$listings, 'destroy'], true);
$router->add('POST', '/listings/{id}/sold', [$listings, 'sold'], true);

// ---------------------------------------------------------------------------
// Reservations (Weeks 8-10 + State/Memento)
// ---------------------------------------------------------------------------
$router->add('GET', '/reservations', [$reservations, 'index']);
$router->add('GET', '/reservations/{id}', [$reservations, 'show']);
$router->add('POST', '/reservations', [$reservations, 'store'], true);
$router->add('PATCH', '/reservations/{id}', [$reservations, 'patch'], true);
$router->add('POST', '/reservations/{id}/accept', [$reservations, 'accept'], true);
$router->add('POST', '/reservations/{id}/decline', [$reservations, 'decline'], true);
$router->add('POST', '/reservations/{id}/cancel', [$reservations, 'cancel'], true);
$router->add('POST', '/reservations/{id}/complete', [$reservations, 'complete'], true);
$router->add('POST', '/reservations/{id}/undo', [$reservations, 'undo'], true);

// ---------------------------------------------------------------------------
// Chats (Weeks 8-10)
// ---------------------------------------------------------------------------
$router->add('GET', '/chats', [$chats, 'index']);
$router->add('GET', '/chats/{id}', [$chats, 'show']);
$router->add('POST', '/chats', [$chats, 'store'], true);
$router->add('GET', '/chats/{id}/messages', [$chats, 'messages']);
$router->add('POST', '/chats/{id}/messages', [$chats, 'send'], true);
$router->add('POST', '/chats/{id}/read', [$chats, 'read'], true);

// Compatibility with the app's existing /chatMessages calls.
$router->add('GET', '/chatMessages', [$chats, 'messagesByQuery']);
$router->add('POST', '/chatMessages', [$chats, 'sendCompat'], true);
$router->add('PATCH', '/chatMessages/{id}', [$chats, 'patchMessage'], true);

// ---------------------------------------------------------------------------
// Notifications (Weeks 8-10; written by Observer)
// ---------------------------------------------------------------------------
$router->add('GET', '/notifications', [$notifications, 'index']);
$router->add('GET', '/notifications/{id}', [$notifications, 'show']);
$router->add('PATCH', '/notifications/{id}', [$notifications, 'patch'], true);
$router->add('POST', '/notifications', [$notifications, 'store']);
$router->add('POST', '/notifications/read-all', [$notifications, 'readAll'], true);

// ---------------------------------------------------------------------------
// Reviews, categories, reports
// ---------------------------------------------------------------------------
$router->add('GET', '/reviews', [$reviews, 'index']);
$router->add('POST', '/reviews', [$reviews, 'store'], true);
$router->add('GET', '/categories', [$categories, 'index']);
$router->add('GET', '/reports/listings', [$reports, 'listings']);

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------
$request = Request::fromGlobals();
$response = $router->dispatch($request);
$response->send();
