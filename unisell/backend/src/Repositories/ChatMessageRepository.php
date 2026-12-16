<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Serializer;

/**
 * Chat messages (Week 15-16 CRUD).
 */
final class ChatMessageRepository
{
    public function all(int $chatId): array
    {
        $statement = Database::connection()->prepare(
            'SELECT * FROM chat_messages WHERE chat_id = :chat_id ORDER BY created_at ASC, id ASC',
        );
        $statement->execute([':chat_id' => $chatId]);

        return array_map([Serializer::class, 'chatMessage'], $statement->fetchAll());
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM chat_messages WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::chatMessage($row);
    }

    public function create(array $data): array
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO chat_messages (chat_id, sender_id, body, is_read, is_sample)
             VALUES (:chat_id, :sender_id, :body, :is_read, :is_sample)',
        );

        $statement->execute([
            ':chat_id' => (int) $data['chatId'],
            ':sender_id' => (int) $data['senderId'],
            ':body' => (string) $data['body'],
            ':is_read' => (int) ($data['read'] ?? false),
            ':is_sample' => (int) ($data['sample'] ?? false),
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new message could not be read back.');
    }

    public function markRead(int $chatId, int $readerId): int
    {
        $statement = Database::connection()->prepare(
            'UPDATE chat_messages
             SET is_read = 1
             WHERE chat_id = :chat_id AND sender_id <> :reader_id AND is_read = 0',
        );
        $statement->execute([':chat_id' => $chatId, ':reader_id' => $readerId]);

        return $statement->rowCount();
    }

    public function markOneRead(int $id): void
    {
        Database::connection()
            ->prepare('UPDATE chat_messages SET is_read = 1 WHERE id = :id')
            ->execute([':id' => $id]);
    }

    public function unreadCount(int $chatId, int $readerId): int
    {
        $statement = Database::connection()->prepare(
            'SELECT COUNT(*) AS total
             FROM chat_messages
             WHERE chat_id = :chat_id AND sender_id <> :reader_id AND is_read = 0',
        );
        $statement->execute([':chat_id' => $chatId, ':reader_id' => $readerId]);
        $row = $statement->fetch();

        return (int) ($row['total'] ?? 0);
    }
}
