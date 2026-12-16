<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Dates;
use UniSell\Core\Serializer;

/**
 * Reserve requests (Week 15-16 CRUD).
 */
final class ReservationRepository
{
    /** @param array<string, mixed> $filters */
    public function all(array $filters = []): array
    {
        [$where, $params] = $this->where($filters);
        $statement = Database::connection()->prepare(
            'SELECT * FROM reservations' . $where . ' ORDER BY created_at DESC, id DESC',
        );
        $statement->execute($params);

        return array_map([Serializer::class, 'reservation'], $statement->fetchAll());
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM reservations WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::reservation($row);
    }

    public function findRecord(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM reservations WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    public function create(array $data): array
    {
        $statement = Database::connection()->prepare(
            'INSERT INTO reservations
                (listing_id, buyer_id, seller_id, buyer_name, buyer_course, buyer_year_level,
                 listing_title, status, meetup_spot, meetup_at, note, is_sample)
             VALUES
                (:listing_id, :buyer_id, :seller_id, :buyer_name, :buyer_course, :buyer_year_level,
                 :listing_title, :status, :meetup_spot, :meetup_at, :note, :is_sample)',
        );

        $statement->execute([
            ':listing_id' => (int) $data['listingId'],
            ':buyer_id' => (int) $data['buyerId'],
            ':seller_id' => (int) $data['sellerId'],
            ':buyer_name' => (string) $data['buyerName'],
            ':buyer_course' => (string) ($data['buyerCourse'] ?? ''),
            ':buyer_year_level' => (string) ($data['buyerYearLevel'] ?? ''),
            ':listing_title' => (string) $data['listingTitle'],
            ':status' => (string) ($data['status'] ?? 'pending'),
            ':meetup_spot' => (string) $data['meetupSpot'],
            ':meetup_at' => Dates::toMysql($data['meetupAt']) ?? Dates::now(),
            ':note' => $data['note'] ?? null,
            ':is_sample' => (int) ($data['isSample'] ?? 0),
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new reservation could not be read back.');
    }

    public function updateStatus(int $id, string $status): array
    {
        $statement = Database::connection()->prepare(
            'UPDATE reservations SET status = :status, updated_at = CURRENT_TIMESTAMP(3) WHERE id = :id',
        );
        $statement->execute([':status' => $status, ':id' => $id]);

        return $this->find($id) ?? throw new \RuntimeException('Reservation not found.');
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): array
    {
        $allowed = [
            'status' => 'status',
            'meetupSpot' => 'meetup_spot',
            'meetup_spot' => 'meetup_spot',
            'note' => 'note',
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

        if (array_key_exists('meetupAt', $data) || array_key_exists('meetup_at', $data)) {
            $sets[] = 'meetup_at = :meetup_at';
            $params[':meetup_at'] = Dates::toMysql($data['meetupAt'] ?? $data['meetup_at']);
        }

        if ($sets === []) {
            return $this->find($id) ?? throw new \RuntimeException('Reservation not found.');
        }

        $sets[] = 'updated_at = CURRENT_TIMESTAMP(3)';
        $sql = 'UPDATE reservations SET ' . implode(', ', $sets) . ' WHERE id = :id';
        Database::connection()->prepare($sql)->execute($params);

        return $this->find($id) ?? throw new \RuntimeException('Reservation not found.');
    }

    public function findAcceptedForListing(int $listingId): ?array
    {
        $statement = Database::connection()->prepare(
            "SELECT * FROM reservations
             WHERE listing_id = :listing_id AND status = 'accepted'
             ORDER BY updated_at DESC, id DESC
             LIMIT 1",
        );
        $statement->execute([':listing_id' => $listingId]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::reservation($row);
    }

    public function countAcceptedForListing(int $listingId, ?int $excludeId = null): int
    {
        $sql = "SELECT COUNT(*) AS total FROM reservations WHERE listing_id = :listing_id AND status = 'accepted'";
        $params = [':listing_id' => $listingId];

        if ($excludeId !== null) {
            $sql .= ' AND id <> :exclude_id';
            $params[':exclude_id'] = $excludeId;
        }

        $statement = Database::connection()->prepare($sql);
        $statement->execute($params);
        $row = $statement->fetch();

        return (int) ($row['total'] ?? 0);
    }

    public function findForBuyerAndListing(int $buyerId, int $listingId): ?array
    {
        $statement = Database::connection()->prepare(
            'SELECT * FROM reservations
             WHERE buyer_id = :buyer_id AND listing_id = :listing_id
             ORDER BY created_at DESC, id DESC
             LIMIT 1',
        );
        $statement->execute([':buyer_id' => $buyerId, ':listing_id' => $listingId]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::reservation($row);
    }

    /** @param array<string, mixed> $filters */
    private function where(array $filters): array
    {
        $conditions = [];
        $params = [];

        $map = [
            'buyerId' => 'buyer_id',
            'buyer_id' => 'buyer_id',
            'sellerId' => 'seller_id',
            'seller_id' => 'seller_id',
            'listingId' => 'listing_id',
            'listing_id' => 'listing_id',
            'status' => 'status',
        ];

        foreach ($map as $input => $column) {
            if (isset($filters[$input]) && $filters[$input] !== '') {
                $placeholder = ':' . $column;
                $conditions[] = $column . ' = ' . $placeholder;
                $params[$placeholder] = $filters[$input];
            }
        }

        if (isset($filters['participantId']) && $filters['participantId'] !== '') {
            $conditions[] = '(buyer_id = :participant_buyer OR seller_id = :participant_seller)';
            $params[':participant_buyer'] = (int) $filters['participantId'];
            $params[':participant_seller'] = (int) $filters['participantId'];
        }

        return [
            $conditions === [] ? '' : ' WHERE ' . implode(' AND ', $conditions),
            $params,
        ];
    }
}
