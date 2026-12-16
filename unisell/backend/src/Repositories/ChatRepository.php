<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Serializer;

/**
 * Conversations (Week 15-16 CRUD).
 */
final class ChatRepository
{
    /** @param array<string, mixed> $filters */
    public function all(array $filters = []): array
    {
        [$where, $params] = $this->where($filters);
        $statement = Database::connection()->prepare(
            'SELECT ch.*, c.name AS category_name
             FROM chats ch
             LEFT JOIN categories c ON c.id = ch.category_id'
            . $where
            . ' ORDER BY ch.updated_at DESC, ch.id DESC',
        );
        $statement->execute($params);

        return array_map([Serializer::class, 'chat'], $statement->fetchAll());
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare(
            'SELECT ch.*, c.name AS category_name
             FROM chats ch
             LEFT JOIN categories c ON c.id = ch.category_id
             WHERE ch.id = :id
             LIMIT 1',
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::chat($row);
    }

    public function findRecord(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM chats WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    public function findForListingBuyer(int $listingId, int $buyerId): ?array
    {
        $statement = Database::connection()->prepare(
            'SELECT ch.*, c.name AS category_name
             FROM chats ch
             LEFT JOIN categories c ON c.id = ch.category_id
             WHERE ch.listing_id = :listing_id AND ch.buyer_id = :buyer_id
             LIMIT 1',
        );
        $statement->execute([':listing_id' => $listingId, ':buyer_id' => $buyerId]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::chat($row);
    }

    public function create(array $data): array
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO chats
                (listing_id, buyer_id, seller_id, buyer_name, seller_name, listing_title,
                 listing_price, listing_image, category_id, listing_status, is_sample)
             VALUES
                (:listing_id, :buyer_id, :seller_id, :buyer_name, :seller_name, :listing_title,
                 :listing_price, :listing_image, :category_id, :listing_status, :is_sample)',
        );

        $statement->execute([
            ':listing_id' => (int) $data['listingId'],
            ':buyer_id' => (int) $data['buyerId'],
            ':seller_id' => (int) $data['sellerId'],
            ':buyer_name' => (string) $data['buyerName'],
            ':seller_name' => (string) $data['sellerName'],
            ':listing_title' => (string) $data['listingTitle'],
            ':listing_price' => (float) $data['listingPrice'],
            ':listing_image' => $data['listingImage'] ?? null,
            ':category_id' => isset($data['categoryId']) ? (int) $data['categoryId'] : null,
            ':listing_status' => (string) ($data['listingStatus'] ?? 'available'),
            ':is_sample' => (int) ($data['isSample'] ?? 0),
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new chat could not be read back.');
    }

    public function touch(int $id): void
    {
        $statement = Database::connection()->prepare(
            'UPDATE chats SET updated_at = CURRENT_TIMESTAMP(3) WHERE id = :id',
        );
        $statement->execute([':id' => $id]);
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): array
    {
        $sets = [];
        $params = [':id' => $id];

        if (array_key_exists('listingStatus', $data)) {
            $sets[] = 'listing_status = :listing_status';
            $params[':listing_status'] = $data['listingStatus'];
        }

        if (array_key_exists('listingTitle', $data)) {
            $sets[] = 'listing_title = :listing_title';
            $params[':listing_title'] = $data['listingTitle'];
        }

        if ($sets === []) {
            return $this->find($id) ?? throw new \RuntimeException('Chat not found.');
        }

        $sets[] = 'updated_at = CURRENT_TIMESTAMP(3)';
        Database::connection()->prepare('UPDATE chats SET ' . implode(', ', $sets) . ' WHERE id = :id')->execute($params);

        return $this->find($id) ?? throw new \RuntimeException('Chat not found.');
    }

    /** @param array<string, mixed> $filters */
    private function where(array $filters): array
    {
        $conditions = [];
        $params = [];

        $map = [
            'buyerId' => 'ch.buyer_id',
            'buyer_id' => 'ch.buyer_id',
            'sellerId' => 'ch.seller_id',
            'seller_id' => 'ch.seller_id',
            'listingId' => 'ch.listing_id',
            'listing_id' => 'ch.listing_id',
        ];

        foreach ($map as $input => $column) {
            if (isset($filters[$input]) && $filters[$input] !== '') {
                $placeholder = ':' . str_replace('.', '_', $column);
                $conditions[] = $column . ' = ' . $placeholder;
                $params[$placeholder] = $filters[$input];
            }
        }

        if (isset($filters['participantId']) && $filters['participantId'] !== '') {
            $conditions[] = '(ch.buyer_id = :participant_buyer OR ch.seller_id = :participant_seller)';
            $params[':participant_buyer'] = (int) $filters['participantId'];
            $params[':participant_seller'] = (int) $filters['participantId'];
        }

        return [
            $conditions === [] ? '' : ' WHERE ' . implode(' AND ', $conditions),
            $params,
        ];
    }
}
