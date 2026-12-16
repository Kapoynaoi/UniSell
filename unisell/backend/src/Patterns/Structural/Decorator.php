<?php

declare(strict_types=1);

namespace UniSell\Patterns\Structural\Decorator;

use UniSell\Core\Config;
use UniSell\Patterns\Structural\Bridge\ListingSource;

/**
 * STRUCTURAL PATTERN — DECORATOR
 * ============================================================================
 * Both decorators implement ListingSource and wrap another source, adding
 * behaviour without changing MySQL or the JSON fallback.
 */
abstract class ListingSourceDecorator implements ListingSource
{
    public function __construct(protected readonly ListingSource $inner)
    {
    }

    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array
    {
        return $this->inner->all($criteria, $limit, $offset, $sort);
    }

    public function find(int $id): ?array
    {
        return $this->inner->find($id);
    }

    public function create(array $data): array
    {
        return $this->inner->create($data);
    }

    public function update(int $id, array $data): array
    {
        return $this->inner->update($id, $data);
    }

    public function delete(int $id): bool
    {
        return $this->inner->delete($id);
    }

    public function count(array $criteria = []): int
    {
        return $this->inner->count($criteria);
    }
}

/**
 * Request-scoped cache: Home, Search and Listing Details often ask for the
 * same row more than once while rendering one response.
 */
final class CachedListingSource extends ListingSourceDecorator
{
    /** @var array<int, array<string, mixed>> */
    private array $byId = [];

    /** @var array<string, array<int, array<string, mixed>>> */
    private array $lists = [];

    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array
    {
        $key = md5((string) json_encode([$criteria, $limit, $offset, $sort]));
        return $this->lists[$key] ??= $this->inner->all($criteria, $limit, $offset, $sort);
    }

    public function find(int $id): ?array
    {
        if (!array_key_exists($id, $this->byId)) {
            $row = $this->inner->find($id);
            if ($row !== null) {
                $this->byId[$id] = $row;
            }
        }

        return $this->byId[$id] ?? null;
    }

    public function create(array $data): array
    {
        $row = $this->inner->create($data);
        $this->invalidate();
        return $row;
    }

    public function update(int $id, array $data): array
    {
        $row = $this->inner->update($id, $data);
        $this->invalidate();
        return $row;
    }

    public function delete(int $id): bool
    {
        $deleted = $this->inner->delete($id);
        $this->invalidate();
        return $deleted;
    }

    private function invalidate(): void
    {
        $this->byId = [];
        $this->lists = [];
    }
}

/**
 * Writes one line per source call to storage/logs/api.log.
 */
final class LoggingListingSource extends ListingSourceDecorator
{
    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array
    {
        $this->log('all', ['criteria' => $criteria, 'limit' => $limit, 'offset' => $offset, 'sort' => $sort]);
        return $this->inner->all($criteria, $limit, $offset, $sort);
    }

    public function find(int $id): ?array
    {
        $this->log('find', ['id' => $id]);
        return $this->inner->find($id);
    }

    public function create(array $data): array
    {
        $this->log('create', ['title' => $data['title'] ?? null]);
        return $this->inner->create($data);
    }

    public function update(int $id, array $data): array
    {
        $this->log('update', ['id' => $id, 'fields' => array_keys($data)]);
        return $this->inner->update($id, $data);
    }

    public function delete(int $id): bool
    {
        $this->log('delete', ['id' => $id]);
        return $this->inner->delete($id);
    }

    public function count(array $criteria = []): int
    {
        $this->log('count', ['criteria' => $criteria]);
        return $this->inner->count($criteria);
    }

    private function log(string $operation, array $context): void
    {
        if (!Config::bool('LOG_QUERIES', true)) {
            return;
        }

        $dir = __DIR__ . '/../../../storage/logs';
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        $line = sprintf(
            "[%s] listing.%s %s\n",
            gmdate('c'),
            $operation,
            json_encode($context, JSON_UNESCAPED_SLASHES),
        );

        @file_put_contents($dir . '/api.log', $line, FILE_APPEND | LOCK_EX);
    }
}
