<?php

declare(strict_types=1);

namespace UniSell\Patterns\Structural\Adapter;

use UniSell\Core\HttpException;
use UniSell\Core\Serializer;

/**
 * STRUCTURAL PATTERN — ADAPTER
 * ============================================================================
 * The legacy json-server file stores camelCase records with a category name.
 * MySQL rows use snake_case with category_id. This adapter converts the old
 * shape into the row shape the rest of the backend already understands, so the
 * JSON fallback does not need a second serializer.
 */
final class JsonListingAdapter
{
    public function __construct(private readonly string $path)
    {
    }

    /** @return array<int, array<string, mixed>> */
    public function rows(): array
    {
        if (!is_file($this->path)) {
            return [];
        }

        $raw = file_get_contents($this->path);
        $decoded = $raw === false ? null : json_decode($raw, true);
        if (!is_array($decoded) || !isset($decoded['listings']) || !is_array($decoded['listings'])) {
            return [];
        }

        $categories = [];
        foreach (($decoded['categories'] ?? []) as $category) {
            $categories[(string) $category['name']] = (int) $category['id'];
        }

        return array_map(fn (array $record): array => $this->row($record, $categories), $decoded['listings']);
    }

    /**
     * @param array<string, mixed> $record
     * @param array<string, int> $categories
     * @return array<string, mixed>
     */
    public function row(array $record, array $categories = []): array
    {
        $category = (string) ($record['category'] ?? '');
        $images = $record['images'] ?? (isset($record['image']) ? [$record['image']] : []);

        return [
            'id' => (int) ($record['id'] ?? 0),
            'seller_id' => (int) ($record['sellerId'] ?? 0),
            'seller_name' => (string) ($record['sellerName'] ?? ''),
            'seller_course' => (string) ($record['sellerCourse'] ?? ''),
            'seller_year_level' => (string) ($record['sellerYearLevel'] ?? ''),
            'category_name' => $category,
            'category_id' => $categories[$category] ?? null,
            'title' => (string) ($record['title'] ?? ''),
            'description' => (string) ($record['description'] ?? ''),
            'price' => (float) ($record['price'] ?? 0),
            'condition' => (string) ($record['condition'] ?? 'Used'),
            'status' => (string) ($record['status'] ?? 'available'),
            'meetup_spot' => (string) ($record['meetupSpot'] ?? ''),
            'image' => $record['image'] ?? null,
            'images' => is_array($images) ? $images : [],
            'image_sources' => is_array($record['imageSources'] ?? null) ? $record['imageSources'] : [],
            'image_type' => $record['imageType'] ?? null,
            'created_at' => $record['createdAt'] ?? null,
            'sold_at' => $record['soldAt'] ?? null,
            'updated_at' => $record['updatedAt'] ?? $record['createdAt'] ?? null,
        ];
    }

    /** @param array<string, mixed> $row */
    public function toApi(array $row): array
    {
        return Serializer::listing($row);
    }

    public function requireFile(): void
    {
        if (!is_file($this->path)) {
            throw new HttpException(503, 'The JSON fallback database is missing.');
        }
    }
}
