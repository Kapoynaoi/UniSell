<?php

declare(strict_types=1);

namespace UniSell\Patterns\Structural\Bridge;

use UniSell\Core\Config;
use UniSell\Core\Database;
use UniSell\Patterns\Structural\Decorator\CachedListingSource;
use UniSell\Patterns\Structural\Decorator\LoggingListingSource;
use UniSell\Repositories\ListingRepository;

/**
 * STRUCTURAL PATTERN — BRIDGE
 * ============================================================================
 * Abstraction: ListingCatalog (what the controllers use).
 * Implementor: ListingSource (MySQL, JSON fallback, ...).
 *
 * The catalog does not know whether rows come from MySQL or the bundled
 * json-server snapshot, so the storage implementation can change without
 * touching a controller.
 */
interface ListingSource
{
    /** @param array<string, mixed> $criteria */
    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array;

    public function find(int $id): ?array;

    /** @param array<string, mixed> $data */
    public function create(array $data): array;

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): array;

    public function delete(int $id): bool;

    /** @param array<string, mixed> $criteria */
    public function count(array $criteria = []): int;
}

/**
 * The abstraction side of the bridge. Controllers depend on this class only.
 */
final class ListingCatalog
{
    public function __construct(private ListingSource $source)
    {
    }

    /** @param array<string, mixed> $criteria */
    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array
    {
        return $this->source->all($criteria, $limit, $offset, $sort);
    }

    public function find(int $id): ?array
    {
        return $this->source->find($id);
    }

    /** @param array<string, mixed> $data */
    public function create(array $data): array
    {
        return $this->source->create($data);
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): array
    {
        return $this->source->update($id, $data);
    }

    public function delete(int $id): bool
    {
        return $this->source->delete($id);
    }

    /** @param array<string, mixed> $criteria */
    public function count(array $criteria = []): int
    {
        return $this->source->count($criteria);
    }

    public function source(): ListingSource
    {
        return $this->source;
    }
}

/**
 * Chooses the concrete implementor and wraps it with the Decorator examples.
 */
final class ListingCatalogFactory
{
    public static function make(): ListingCatalog
    {
        if (Database::isAvailable()) {
            $source = new ListingRepository();
        } elseif (Config::bool('FALLBACK_TO_JSON', true)) {
            $path = __DIR__ . '/../../../../' . ltrim(Config::string('JSON_DB_PATH', 'server/db.seed.json'), '/');
            $source = new JsonListingSource($path);
        } else {
            throw new \RuntimeException('MySQL is unavailable and JSON fallback is disabled.');
        }

        $source = new LoggingListingSource($source);
        $source = new CachedListingSource($source);

        return new ListingCatalog($source);
    }
}

/**
 * Read-only implementor used when MySQL is down. It is still a full
 * ListingSource, so the Bridge abstraction and all controllers keep working.
 */
final class JsonListingSource implements ListingSource
{
    private \UniSell\Patterns\Structural\Adapter\JsonListingAdapter $adapter;

    public function __construct(string $path)
    {
        $this->adapter = new \UniSell\Patterns\Structural\Adapter\JsonListingAdapter($path);
    }

    public function all(array $criteria = [], int $limit = 0, int $offset = 0, string $sort = 'newest'): array
    {
        $rows = array_values(array_filter($this->adapter->rows(), function (array $row) use ($criteria): bool {
            if (isset($criteria['sellerId']) && (int) $row['seller_id'] !== (int) $criteria['sellerId']) {
                return false;
            }
            if (!empty($criteria['status']) && $row['status'] !== $criteria['status']) {
                return false;
            }
            if (!empty($criteria['category']) && $row['category_name'] !== $criteria['category']) {
                return false;
            }
            if (isset($criteria['minPrice']) && is_numeric($criteria['minPrice']) && $row['price'] < (float) $criteria['minPrice']) {
                return false;
            }
            if (isset($criteria['maxPrice']) && is_numeric($criteria['maxPrice']) && $row['price'] > (float) $criteria['maxPrice']) {
                return false;
            }
            if (!empty($criteria['q'])) {
                $term = mb_strtolower((string) $criteria['q']);
                if (!str_contains(mb_strtolower($row['title']), $term) && !str_contains(mb_strtolower($row['description']), $term)) {
                    return false;
                }
            }
            return true;
        }));

        usort($rows, static function (array $a, array $b) use ($sort): int {
            return match ($sort) {
                'price_asc' => $a['price'] <=> $b['price'],
                'price_desc' => $b['price'] <=> $a['price'],
                'title_asc' => strcasecmp($a['title'], $b['title']),
                default => strcmp((string) $b['created_at'], (string) $a['created_at']),
            };
        });

        if ($offset > 0) {
            $rows = array_slice($rows, $offset);
        }
        if ($limit > 0) {
            $rows = array_slice($rows, 0, $limit);
        }

        return array_map(fn (array $row): array => \UniSell\Core\Serializer::listing($row), $rows);
    }

    public function find(int $id): ?array
    {
        foreach ($this->adapter->rows() as $row) {
            if ((int) $row['id'] === $id) {
                return \UniSell\Core\Serializer::listing($row);
            }
        }

        return null;
    }

    public function create(array $data): array
    {
        throw new \UniSell\Core\HttpException(503, 'MySQL is offline; the JSON fallback is read-only.');
    }

    public function update(int $id, array $data): array
    {
        throw new \UniSell\Core\HttpException(503, 'MySQL is offline; the JSON fallback is read-only.');
    }

    public function delete(int $id): bool
    {
        throw new \UniSell\Core\HttpException(503, 'MySQL is offline; the JSON fallback is read-only.');
    }

    public function count(array $criteria = []): int
    {
        return count($this->all($criteria));
    }
}
