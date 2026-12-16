<?php

declare(strict_types=1);

namespace UniSell\Patterns\Behavioral\Visitor;

/**
 * BEHAVIORAL PATTERN — VISITOR
 * ============================================================================
 * Reports walk a list of listings and let the visitor decide what to collect.
 * Adding a new report does not change ListingCatalog or the controller.
 */
interface ListingVisitor
{
    /** @param array<string, mixed> $listing */
    public function visit(array $listing): void;
}

final class ListingReportVisitor implements ListingVisitor
{
    private int $count = 0;
    private float $totalValue = 0.0;
    private ?float $minPrice = null;
    private ?float $maxPrice = null;

    /** @var array<string, int> */
    private array $byCategory = [];

    /** @var array<string, int> */
    private array $byStatus = [];

    public function visit(array $listing): void
    {
        $price = (float) $listing['price'];
        $category = (string) $listing['category'];
        $status = (string) $listing['status'];

        $this->count++;
        $this->totalValue += $price;
        $this->minPrice = $this->minPrice === null ? $price : min($this->minPrice, $price);
        $this->maxPrice = $this->maxPrice === null ? $price : max($this->maxPrice, $price);
        $this->byCategory[$category] = ($this->byCategory[$category] ?? 0) + 1;
        $this->byStatus[$status] = ($this->byStatus[$status] ?? 0) + 1;
    }

    /** @return array<string, mixed> */
    public function summary(): array
    {
        return [
            'totalListings' => $this->count,
            'totalValue' => round($this->totalValue, 2),
            'averagePrice' => $this->count === 0 ? 0 : round($this->totalValue / $this->count, 2),
            'minPrice' => $this->minPrice,
            'maxPrice' => $this->maxPrice,
            'byCategory' => $this->byCategory,
            'byStatus' => $this->byStatus,
            'generatedAt' => gmdate('c'),
        ];
    }
}

final class CsvListingVisitor implements ListingVisitor
{
    /** @var array<int, array<string, mixed>> */
    private array $rows = [];

    public function visit(array $listing): void
    {
        $this->rows[] = $listing;
    }

    public function csv(): string
    {
        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            return '';
        }

        fputcsv($handle, ['id', 'title', 'category', 'price', 'condition', 'status', 'seller', 'createdAt']);

        foreach ($this->rows as $listing) {
            fputcsv($handle, [
                $listing['id'],
                $listing['title'],
                $listing['category'],
                $listing['price'],
                $listing['condition'],
                $listing['status'],
                $listing['sellerName'],
                $listing['createdAt'],
            ]);
        }

        rewind($handle);
        $csv = stream_get_contents($handle) ?: '';
        fclose($handle);

        return $csv;
    }
}
