<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Serializer;

/**
 * Reviews (Week 15-16 CRUD).
 */
final class ReviewRepository
{
    /** @param array<string, mixed> $filters */
    public function all(array $filters = []): array
    {
        [$where, $params] = $this->where($filters);
        $statement = Database::connection()->prepare(
            'SELECT * FROM reviews' . $where . ' ORDER BY created_at DESC, id DESC',
        );
        $statement->execute($params);

        return array_map([Serializer::class, 'review'], $statement->fetchAll());
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM reviews WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::review($row);
    }

    public function exists(int $reservationId, int $reviewerId): bool
    {
        $statement = Database::connection()->prepare(
            'SELECT 1 FROM reviews WHERE reservation_id = :reservation_id AND reviewer_id = :reviewer_id LIMIT 1',
        );
        $statement->execute([':reservation_id' => $reservationId, ':reviewer_id' => $reviewerId]);

        return $statement->fetchColumn() !== false;
    }

    public function create(array $data): array
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO reviews
                (listing_id, reservation_id, reviewer_id, reviewer_name, reviewee_id, reviewee_name,
                 rating, tags, comment, is_sample)
             VALUES
                (:listing_id, :reservation_id, :reviewer_id, :reviewer_name, :reviewee_id, :reviewee_name,
                 :rating, :tags, :comment, :is_sample)',
        );

        $tags = $data['tags'] ?? [];
        $statement->execute([
            ':listing_id' => (int) $data['listingId'],
            ':reservation_id' => (int) $data['reservationId'],
            ':reviewer_id' => (int) $data['reviewerId'],
            ':reviewer_name' => (string) $data['reviewerName'],
            ':reviewee_id' => (int) $data['revieweeId'],
            ':reviewee_name' => (string) $data['revieweeName'],
            ':rating' => (int) $data['rating'],
            ':tags' => is_array($tags) ? json_encode($tags, JSON_UNESCAPED_UNICODE) : null,
            ':comment' => $data['comment'] ?? null,
            ':is_sample' => (int) ($data['sample'] ?? false),
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new review could not be read back.');
    }

    /** @param array<string, mixed> $filters */
    private function where(array $filters): array
    {
        $conditions = [];
        $params = [];

        $map = [
            'revieweeId' => 'reviewee_id',
            'reviewee_id' => 'reviewee_id',
            'reviewerId' => 'reviewer_id',
            'reviewer_id' => 'reviewer_id',
            'listingId' => 'listing_id',
            'listing_id' => 'listing_id',
            'reservationId' => 'reservation_id',
            'reservation_id' => 'reservation_id',
        ];

        foreach ($map as $input => $column) {
            if (isset($filters[$input]) && $filters[$input] !== '') {
                $placeholder = ':' . $column;
                $conditions[] = $column . ' = ' . $placeholder;
                $params[$placeholder] = $filters[$input];
            }
        }

        return [
            $conditions === [] ? '' : ' WHERE ' . implode(' AND ', $conditions),
            $params,
        ];
    }
}
