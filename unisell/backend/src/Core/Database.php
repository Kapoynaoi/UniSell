<?php

declare(strict_types=1);

namespace UniSell\Core;

use PDO;
use PDOException;
use RuntimeException;

/**
 * PDO connection factory (Week 15-16).
 *
 * Prepared statements are real server-side prepares; emulation is disabled so
 * the SQL-injection protection is genuine.
 */
final class Database
{
    private static ?PDO $pdo = null;
    private static bool $failed = false;

    public static function connection(): PDO
    {
        if (self::$pdo instanceof PDO) {
            return self::$pdo;
        }

        if (self::$failed) {
            throw new RuntimeException('Database connection is unavailable.');
        }

        $host = Config::get('DB_HOST', '127.0.0.1');
        $port = Config::int('DB_PORT', 3306);
        $name = Config::get('DB_NAME', 'unisell');
        $user = Config::get('DB_USER', 'root');
        $pass = Config::get('DB_PASS', '');

        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $name);

        try {
            self::$pdo = new PDO($dsn, (string) $user, (string) $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_STRINGIFY_FETCHES => false,
            ]);
        } catch (PDOException $exception) {
            self::$failed = true;
            throw new RuntimeException('Could not connect to MySQL: ' . $exception->getMessage(), 0, $exception);
        }

        return self::$pdo;
    }

    public static function isAvailable(): bool
    {
        try {
            self::connection();
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Run a callback inside a transaction and roll back on any exception.
     */
    public static function transaction(callable $callback): mixed
    {
        $pdo = self::connection();
        $pdo->beginTransaction();

        try {
            $result = $callback($pdo);
            $pdo->commit();
            return $result;
        } catch (\Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
