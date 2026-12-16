<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use PDO;
use UniSell\Core\Database;
use UniSell\Core\HttpException;
use UniSell\Core\Serializer;
use UniSell\Patterns\Behavioral\Strategy\ListingSortFactory;
use UniSell\Patterns\Structural\Bridge\ListingSource;
use UniSell\Patterns\Structural\Composite\AllOfFilter;
use UniSell\Patterns\Structural\Composite\CategoryFilter;
use UniSell\Patterns\Structural\Composite\EqualityFilter;
use UniSell\Patterns\Structural\Composite\PriceFilter;
use UniSell\Patterns\Structural\Composite\SearchFilter;

/**
 * MySQL implementor for the Bridge. The Composite filters build the WHERE
 * clause and the Strategy factory chooses the ORDER BY clause.
 */
final class ListingRepository implements ListingSource
{
    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array
    {
        [$where, $params] = $this->where($criteria);
        $orderBy = ListingSortFactory::make($sort)->orderBy();

        $sql = 'SELECT l.*, c.name AS category_name
                FROM listings l
                JOIN categories c ON c.id = l.category_id'
            . $where
            . ' ORDER BY ' . $orderBy;

        if ($limit > 0) {
            $sql .= ' LIMIT ' . max(0, $limit) . ' OFFSET ' . max(0, $offset);
        }

        $statement = Database::connection()->prepare($sql);
        $statement->execute($params);

        return array_map([Serializer::class, 'listing'], $statement->fetchAll());
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare(
            'SELECT l.*, c.name AS category_name
             FROM listings l
             JOIN categories c ON c.id = l.category_id
             WHERE l.id = :id
             LIMIT 1',
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::listing($row);
    }

    public function create(array $data): array
    {
        $categoryId = $this->categoryId((string) ($data['category'] ?? 'Others'));

        $statement = Database::connection()->prepare(
            'INSERT INTO listings
                (seller_id, seller_name, seller_course, seller_year_level, category_id,
                 title, description, price, `condition`, status, meetup_spot,
                 image, images, image_sources, image_type, created_at)
             VALUES
                (:seller_id, :seller_name, :seller_course, :seller_year_level, :category_id,
                 :title, :description, :price, :condition, :status, :meetup_spot,
                 :image, :images, :image_sources, :image_type, CURRENT_TIMESTAMP(3))',
        );

        $statement->execute([
            ':seller_id' => (int) $data['sellerId'],
            ':seller_name' => (string) ($data['sellerName'] ?? ''),
            ':seller_course' => (string) ($data['sellerCourse'] ?? ''),
            ':seller_year_level' => (string) ($data['sellerYearLevel'] ?? ''),
            ':category_id' => $categoryId,
            ':title' => (string) $data['title'],
            ':description' => (string) $data['description'],
            ':price' => (float) $data['price'],
            ':condition' => (string) ($data['condition'] ?? 'Used'),
            ':status' => (string) ($data['status'] ?? 'available'),
            ':meetup_spot' => (string) ($data['meetupSpot'] ?? ''),
            ':image' => $data['image'] ?? null,
            ':images' => $this->jsonOrNull($data['images'] ?? null),
            ':image_sources' => $this->jsonOrNull($data['imageSources'] ?? null),
            ':image_type' => $data['imageType'] ?? null,
        ]);

        return $this->find((int) Database::connection()->lastInsertId())
            ?? throw new \RuntimeException('The new listing could not be read back.');
    }

    public function update(int $id, array $data): array
    {
        $allowed = [
            'title' => 'title',
            'description' => 'description',
            'price' => 'price',
            'condition' => '`condition`',
            'status' => 'status',
            'meetupSpot' => 'meetup_spot',
            'meetup_spot' => 'meetup_spot',
            'image' => 'image',
            'imageType' => 'image_type',
            'image_type' => 'image_type',
            'soldAt' => 'sold_at',
            'sold_at' => 'sold_at',
            'sellerName' => 'seller_name',
            'seller_name' => 'seller_name',
            'sellerCourse' => 'seller_course',
            'seller_course' => 'seller_course',
            'sellerYearLevel' => 'seller_year_level',
            'seller_year_level' => 'seller_year_level',
        ];

        $sets = [];
        $params = [':id' => $id];

        foreach ($allowed as $input => $column) {
            if (array_key_exists($input, $data)) {
                $placeholder = ':v_' . preg_replace('/[^a-z_]/i', '', $column);
                $sets[] = $column . ' = ' . $placeholder;
                $params[$placeholder] = $data[$input];
            }
        }

        if (array_key_exists('category', $data)) {
            $sets[] = 'category_id = :category_id';
            $params[':category_id'] = $this->categoryId((string) $data['category']);
        }

        if (array_key_exists('images', $data)) {
            $sets[] = 'images = :images';
            $params[':images'] = $this->jsonOrNull($data['images']);
        }

        if (array_key_exists('imageSources', $data)) {
            $sets[] = 'image_sources = :image_sources';
            $params[':image_sources'] = $this->jsonOrNull($data['imageSources']);
        }

        if ($sets === []) {
            return $this->find($id) ?? throw new HttpException(404, 'Listing not found.');
        }

        $sets[] = 'updated_at = CURRENT_TIMESTAMP(3)';
        $sql = 'UPDATE listings SET ' . implode(', ', $sets) . ' WHERE id = :id';
        Database::connection()->prepare($sql)->execute($params);

        return $this->find($id) ?? throw new HttpException(404, 'Listing not found.');
    }

    public function delete(int $id): bool
    {
        $statement = Database::connection()->prepare('DELETE FROM listings WHERE id = :id');
        $statement->execute([':id' => $id]);

        return $statement->rowCount() > 0;
    }

    public function count(array $criteria = []): int
    {
        [$where, $params] = $this->where($criteria);
        $statement = Database::connection()->prepare(
            'SELECT COUNT(*) AS total
             FROM listings l
             JOIN categories c ON c.id = l.category_id'
            . $where,
        );
        $statement->execute($params);
        $row = $statement->fetch();

        return (int) ($row['total'] ?? 0);
    }

    /**
     * @param array<string, mixed> $criteria
     * @return array{0: string, 1: array<string, mixed>}
     */
    private function where(array $criteria): array
    {
        $filter = new AllOfFilter([
            new EqualityFilter('l.status', $criteria['status'] ?? null, 'status'),
            new EqualityFilter('l.seller_id', $criteria['sellerId'] ?? $criteria['seller_id'] ?? null, 'seller'),
            new CategoryFilter($criteria['category'] ?? null),
            new PriceFilter($criteria['minPrice'] ?? null, $criteria['maxPrice'] ?? null),
            new SearchFilter($criteria['q'] ?? null),
        ]);

        $conditions = [];
        $params = [];
        $filter->apply($conditions, $params);

        return [
            $conditions === [] ? '' : ' WHERE ' . implode(' AND ', $conditions),
            $params,
        ];
    }

    private function categoryId(string $name): int
    {
        $statement = Database::connection()->prepare('SELECT id FROM categories WHERE name = :name LIMIT 1');
        $statement->execute([':name' => $name]);
        $row = $statement->fetch();

        if ($row === false) {
            throw new HttpException(422, 'Choose a valid category.');
        }

        return (int) $row['id'];
    }

    private function jsonOrNull(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (is_string($value)) {
            return $value;
        }

        return (string) json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
