<?php

declare(strict_types=1);

namespace UniSell\Repositories;

use UniSell\Core\Database;
use UniSell\Core\Serializer;

/**
 * Fixed category reference data.
 */
final class CategoryRepository
{
    public function all(): array
    {
        $rows = Database::connection()->query('SELECT * FROM categories ORDER BY id ASC')->fetchAll();
        return array_map([Serializer::class, 'category'], $rows);
    }

    public function find(int $id): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM categories WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::category($row);
    }

    public function findByName(string $name): ?array
    {
        $statement = Database::connection()->prepare('SELECT * FROM categories WHERE name = :name LIMIT 1');
        $statement->execute([':name' => $name]);
        $row = $statement->fetch();

        return $row === false ? null : Serializer::category($row);
    }

    public function idForName(string $name): ?int
    {
        $category = $this->findByName($name);
        return $category === null ? null : (int) $category['id'];
    }
}
