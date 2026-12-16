<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Serializer;

/**
 * In-app notifications, written by the Observer (Week 6-7 + 15-16).
 */
final class NotificationRepository
{
    /** @param array<string, mixed> $filters */
    public function all(array $filters = []): array
    {
        [$where, $params] = $this->where($filters);
        $statement = Database::connection()->prepare(
            'SELECT * FROM notifications' . $where . ' ORDER BY created_at DESC, id DESC',
        );
        $statement->execute($params);

        return array_map([Serializer::class, 'notification'], $statement->fetchAll());
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM notifications WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::notification($row);
    }

    public function create(array $data): array
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO notifications
                (user_id, title, detail, tone, target, listing_id, reservation_id, is_read, is_sample)
             VALUES
                (:user_id, :title, :detail, :tone, :target, :listing_id, :reservation_id, :is_read, :is_sample)',
        );

        $statement->execute([
            ':user_id' => (int) $data['userId'],
            ':title' => (string) $data['title'],
            ':detail' => (string) $data['detail'],
            ':tone' => (string) ($data['tone'] ?? 'teal'),
            ':target' => (string) ($data['target'] ?? 'none'),
            ':listing_id' => isset($data['listingId']) ? (int) $data['listingId'] : null,
            ':reservation_id' => isset($data['reservationId']) ? (int) $data['reservationId'] : null,
            ':is_read' => (int) ($data['read'] ?? false),
            ':is_sample' => (int) ($data['sample'] ?? false),
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new notification could not be read back.');
    }

    public function markRead(int $id): void
    {
        Database::connection()
            ->prepare('UPDATE notifications SET is_read = 1 WHERE id = :id')
            ->execute([':id' => $id]);
    }

    public function markAllRead(int $userId): int
    {
        $statement = Database::connection()->prepare(
            'UPDATE notifications SET is_read = 1 WHERE user_id = :user_id AND is_read = 0',
        );
        $statement->execute([':user_id' => $userId]);

        return $statement->rowCount();
    }

    public function unreadCount(int $userId): int
    {
        $statement = Database::connection()->prepare(
            'SELECT COUNT(*) AS total FROM notifications WHERE user_id = :user_id AND is_read = 0',
        );
        $statement->execute([':user_id' => $userId]);
        $row = $statement->fetch();

        return (int) ($row['total'] ?? 0);
    }

    /** @param array<string, mixed> $filters */
    private function where(array $filters): array
    {
        $conditions = [];
        $params = [];

        if (isset($filters['userId']) && $filters['userId'] !== '') {
            $conditions[] = 'user_id = :user_id';
            $params[':user_id'] = (int) $filters['userId'];
        }

        if (array_key_exists('read', $filters) && $filters['read'] !== '') {
            $conditions[] = 'is_read = :is_read';
            $params[':is_read'] = filter_var($filters['read'], FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
        }

        return [
            $conditions === [] ? '' : ' WHERE ' . implode(' AND ', $conditions),
            $params,
        ];
    }
}
