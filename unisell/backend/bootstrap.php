<?php

declare(strict_types=1);

/**
 * UniSell PHP backend bootstrap.
 *
 * Loads .env, starts the PHP session, registers a PSR-4 autoloader for the
 * one-class-per-file classes, and requires the pattern group files (which hold
 * several small classes each so the design-pattern demos stay readable).
 */

use UniSell\Core\Config;
use UniSell\Core\Response;

require_once __DIR__ . '/src/Core/Config.php';

Config::load(__DIR__ . '/.env');

date_default_timezone_set(Config::get('APP_TIMEZONE', 'UTC'));

/**
 * PSR-4 autoloader for UniSell\...
 * Example: UniSell\Core\Database -> src/Core/Database.php
 */
spl_autoload_register(static function (string $class): void {
    $prefix = 'UniSell\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }

    $relative = substr($class, strlen($prefix));
    $file = __DIR__ . '/src/' . str_replace('\\', '/', $relative) . '.php';

    if (is_file($file)) {
        require_once $file;
    }
});

/**
 * Group files contain several related classes (one pattern per file).
 * Requiring them up front keeps the autoloader simple and makes the pattern
 * boundaries obvious when the instructor opens the folder.
 */
$patternFiles = [
    'Patterns/Structural/Adapter.php',
    'Patterns/Structural/Bridge.php',
    'Patterns/Structural/Composite.php',
    'Patterns/Structural/Decorator.php',
    'Patterns/Structural/Facade.php',
    'Patterns/Structural/Flyweight.php',
    'Patterns/Structural/Proxy.php',
    'Patterns/Behavioral/ChainOfResponsibility.php',
    'Patterns/Behavioral/Command.php',
    'Patterns/Behavioral/Iterator.php',
    'Patterns/Behavioral/Mediator.php',
    'Patterns/Behavioral/Memento.php',
    'Patterns/Behavioral/Observer.php',
    'Patterns/Behavioral/State.php',
    'Patterns/Behavioral/Strategy.php',
    'Patterns/Behavioral/TemplateMethod.php',
    'Patterns/Behavioral/Visitor.php',
];

foreach ($patternFiles as $patternFile) {
    $path = __DIR__ . '/src/' . $patternFile;
    if (is_file($path)) {
        require_once $path;
    }
}

/**
 * CORS for the Expo web preview. The mobile app does not need it, but the
 * browser preview and Postman do.
 */
$origin = Config::get('CORS_ORIGIN', '*');
header('Access-Control-Allow-Origin: ' . $origin);
header('Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key, X-Requested-With');
header('Access-Control-Max-Age: 86400');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

/**
 * Session + persistent-login cookie (Week 17).
 */
if (session_status() !== PHP_SESSION_ACTIVE) {
    session_name(Config::get('SESSION_NAME', 'UNISELL_SESSION'));
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => Config::bool('SESSION_SECURE', false),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/**
 * JSON error handling. Controllers throw HttpException for expected errors;
 * anything else is logged and returned as a generic 500.
 */
set_exception_handler(static function (Throwable $exception): void {
    if ($exception instanceof UniSell\Core\HttpException) {
        Response::error($exception->getMessage(), $exception->status())->send();
        return;
    }

    error_log('[UniSell] ' . $exception::class . ': ' . $exception->getMessage());
    error_log($exception->getTraceAsString());

    Response::error('Something went wrong on the server.', 500)->send();
});
