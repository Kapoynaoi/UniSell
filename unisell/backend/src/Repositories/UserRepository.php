<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use PDO;
use UniSell\Core\Database;
use UniSell\Core\Serializer;

/**
 * Student accounts (Week 15-16 CRUD + Week 11 password security).
 */
final class UserRepository
{
    public function all(): array
    {
        $rows = Database::connection()
            ->query('SELECT * FROM users ORDER BY created_at DESC')
            ->fetchAll();

        return array_map([Serializer::class, 'user'], $rows);
    }

    public function find(int $id): ?array
    {
        $row = $this->findRecord($id);
        return $row === null ? null : Serializer::user($row);
    }

    public function findRecord(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    public function findByEmail(string $email): ?array
    {
        $row = $this->findRecordByEmail($email);
        return $row === null ? null : Serializer::user($row);
    }

    public function findRecordByEmail(string $email): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM users WHERE email = :email LIMIT 1');
        $statement->execute([':email' => strtolower(trim($email))]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    public function findRecordByGoogleSub(string $googleSub): ?array
    {
        $trimmed = trim($googleSub);
        if ($trimmed === '') {
            return null;
        }

        $statement = Database::connection()->prepare('SELECT * FROM users WHERE google_sub = :google_sub LIMIT 1');
        $statement->execute([':google_sub' => $trimmed]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    public function findActiveAdminWithPassword(): ?array
    {
        $statement = Database::connection()->query(
            "SELECT * FROM users
             WHERE role = 'admin'
               AND password_hash IS NOT NULL
               AND password_hash <> ''
               AND is_active = 1
             ORDER BY id ASC
             LIMIT 1",
        );
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    public function findAdminByEmail(string $email): ?array
    {
        $statement = Database::connection()->prepare(
            "SELECT * FROM users WHERE email = :email AND role = 'admin' LIMIT 1",
        );
        $statement->execute([':email' => strtolower(trim($email))]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function allStudents(): array
    {
        $rows = Database::connection()
            ->query("SELECT * FROM users WHERE role = 'student' ORDER BY created_at DESC")
            ->fetchAll();

        return array_map([Serializer::class, 'user'], $rows);
    }

    /**
     * @param array<string, mixed> $data
     */
    public function create(array $data): array
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO users (
                name, email, password_hash, google_sub, auth_provider,
                email_verified, role, is_active, course, year_level,
                student_id, photo, is_verified
             )
             VALUES (
                :name, :email, :password_hash, :google_sub, :auth_provider,
                :email_verified, :role, :is_active, :course, :year_level,
                :student_id, :photo, :is_verified
             )',
        );

        $statement->execute([
            ':name' => $data['name'],
            ':email' => strtolower(trim((string) $data['email'])),
            ':password_hash' => $data['password_hash'] ?? null,
            ':google_sub' => $data['google_sub'] ?? null,
            ':auth_provider' => $data['auth_provider'] ?? 'local',
            ':email_verified' => (int) ($data['email_verified'] ?? 0),
            ':role' => ($data['role'] ?? 'student') === 'admin' ? 'admin' : 'student',
            ':is_active' => (int) ($data['is_active'] ?? 1),
            ':course' => $data['course'] ?? '',
            ':year_level' => $data['year_level'] ?? '',
            ':student_id' => $data['student_id'] ?? null,
            ':photo' => $data['photo'] ?? null,
            ':is_verified' => (int) ($data['is_verified'] ?? 1),
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new user could not be read back.');
    }

    /**
     * @param array<string, mixed> $data
     */
    public function update(int $id, array $data): array
    {
        $allowed = [
            'name' => 'name',
            'course' => 'course',
            'yearLevel' => 'year_level',
            'year_level' => 'year_level',
            'studentId' => 'student_id',
            'student_id' => 'student_id',
            'photo' => 'photo',
            'isVerified' => 'is_verified',
            'is_verified' => 'is_verified',
            'googleSub' => 'google_sub',
            'google_sub' => 'google_sub',
            'authProvider' => 'auth_provider',
            'auth_provider' => 'auth_provider',
            'emailVerified' => 'email_verified',
            'email_verified' => 'email_verified',
            'role' => 'role',
            'isActive' => 'is_active',
            'is_active' => 'is_active',
        ];

        $sets = [];
        $params = [':id' => $id];

        foreach ($allowed as $input => $column) {
            if (array_key_exists($input, $data)) {
                $placeholder = ':v_' . $column;
                $sets[] = $column . ' = ' . $placeholder;
                $params[$placeholder] = $data[$input];
            }
        }

        if ($sets === []) {
            return $this->find($id) ?? throw new \RuntimeException('User not found.');
        }

        $sets[] = 'updated_at = CURRENT_TIMESTAMP(3)';
        $sql = 'UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = :id';
        Database::connection()->prepare($sql)->execute($params);

        return $this->find($id) ?? throw new \RuntimeException('User not found.');
    }

    public function updatePassword(int $id, string $hash): void
    {
        $statement = Database::connection()->prepare(
            'UPDATE users SET password_hash = :hash, updated_at = CURRENT_TIMESTAMP(3) WHERE id = :id',
        );
        $statement->execute([':hash' => $hash, ':id' => $id]);
    }

    /**
     * Supports both bcrypt/Argon2 hashes created by PHP and the SHA-256 hashes
     * used by the SQL seed file, so the demo accounts work immediately.
     */
    public function verifyPassword(array $record, string $password): bool
    {
        $hash = (string) ($record['password_hash'] ?? '');

        if ($hash === '') {
            return false;
        }

        if (password_verify($password, $hash)) {
            return true;
        }

        return hash_equals($hash, hash('sha256', $password));
    }

    /**
     * Keep the denormalized seller_* columns in sync after a profile edit.
     */
    public function updateListingSnapshots(int $userId, array $user): void
    {
        $statement = Database::connection()->prepare(
            'UPDATE listings
             SET seller_name = :name,
                 seller_course = :course,
                 seller_year_level = :year_level,
                 updated_at = CURRENT_TIMESTAMP(3)
             WHERE seller_id = :id',
        );

        $statement->execute([
            ':name' => $user['name'] ?? '',
            ':course' => $user['course'] ?? '',
            ':year_level' => $user['yearLevel'] ?? '',
            ':id' => $userId,
        ]);
    }
}
