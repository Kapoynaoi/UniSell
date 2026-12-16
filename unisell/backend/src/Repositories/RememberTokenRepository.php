<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Dates;

/**
 * Persistent-login tokens for Week 17 (selector + validator cookie pattern).
 */
final class RememberTokenRepository
{
    public function create(int $userId, string $selector, string $validatorHash, string $expiresAt): void
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO remember_tokens (user_id, selector, validator_hash, expires_at)
             VALUES (:user_id, :selector, :validator_hash, :expires_at)',
        );

        $statement->execute([
            ':user_id' => $userId,
            ':selector' => $selector,
            ':validator_hash' => $validatorHash,
            ':expires_at' => Dates::toMysql($expiresAt) ?? Dates::now(),
        ]);
    }

    public function findValid(string $selector, string $validator): ?array
    {
        $statement = Database::connection()->prepare(
            'SELECT * FROM remember_tokens
             WHERE selector = :selector AND expires_at > CURRENT_TIMESTAMP
             LIMIT 1',
        );
        $statement->execute([':selector' => $selector]);
        $row = $statement->fetch();

        if ($row === false) {
            return null;
        }

        if (!hash_equals((string) $row['validator_hash'], hash('sha256', $validator))) {
            return null;
        }

        return $row;
    }

    public function deleteBySelector(string $selector): void
    {
        Database::connection()
            ->prepare('DELETE FROM remember_tokens WHERE selector = :selector')
            ->execute([':selector' => $selector]);
    }

    public function deleteForUser(int $userId): void
    {
        Database::connection()
            ->prepare('DELETE FROM remember_tokens WHERE user_id = :user_id')
            ->execute([':user_id' => $userId]);
    }

    public function purgeExpired(): void
    {
        Database::connection()
            ->prepare('DELETE FROM remember_tokens WHERE expires_at <= CURRENT_TIMESTAMP')
            ->execute();
    }
}
