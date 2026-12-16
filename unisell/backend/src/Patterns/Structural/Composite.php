<?php

declare(strict_types=1);

namespace UniSell\Patterns\Structural\Composite;

/**
 * STRUCTURAL PATTERN — COMPOSITE
 * ============================================================================
 * A listing query is a tree of filters. Leaves match one column; AllOfFilter
 * and AnyOfFilter compose children into AND / OR groups. ListingRepository
 * receives one root filter and does not care how deep the tree is.
 */
interface ListingFilter
{
    /**
     * @param array<int, string> $conditions
     * @param array<string, mixed> $params
     */
    public function apply(array &$conditions, array &$params): void;
}

final class AllOfFilter implements ListingFilter
{
    /** @param array<int, ListingFilter> $filters */
    public function __construct(private readonly array $filters)
    {
    }

    public function apply(array &$conditions, array &$params): void
    {
        foreach ($this->filters as $filter) {
            $filter->apply($conditions, $params);
        }
    }
}

final class AnyOfFilter implements ListingFilter
{
    /** @param array<int, ListingFilter> $filters */
    public function __construct(private readonly array $filters)
    {
    }

    public function apply(array &$conditions, array &$params): void
    {
        $parts = [];
        $local = [];

        foreach ($this->filters as $filter) {
            $filter->apply($parts, $local);
        }

        if ($parts !== []) {
            $conditions[] = '(' . implode(' OR ', $parts) . ')';
            $params += $local;
        }
    }
}

final class EqualityFilter implements ListingFilter
{
    public function __construct(
        private readonly string $column,
        private readonly mixed $value,
        private readonly string $name = 'eq',
    ) {
    }

    public function apply(array &$conditions, array &$params): void
    {
        if ($this->value === null || $this->value === '') {
            return;
        }

        $param = ':' . $this->name . '_' . bin2hex(random_bytes(3));
        $conditions[] = $this->column . ' = ' . $param;
        $params[$param] = $this->value;
    }
}

final class CategoryFilter implements ListingFilter
{
    public function __construct(private readonly mixed $category)
    {
    }

    public function apply(array &$conditions, array &$params): void
    {
        if ($this->category === null || $this->category === '') {
            return;
        }

        $param = ':category_' . bin2hex(random_bytes(3));
        $conditions[] = 'c.name = ' . $param;
        $params[$param] = (string) $this->category;
    }
}

final class PriceFilter implements ListingFilter
{
    public function __construct(
        private readonly mixed $min,
        private readonly mixed $max,
    ) {
    }

    public function apply(array &$conditions, array &$params): void
    {
        if (is_numeric($this->min)) {
            $param = ':min_price_' . bin2hex(random_bytes(3));
            $conditions[] = 'l.price >= ' . $param;
            $params[$param] = (float) $this->min;
        }

        if (is_numeric($this->max)) {
            $param = ':max_price_' . bin2hex(random_bytes(3));
            $conditions[] = 'l.price <= ' . $param;
            $params[$param] = (float) $this->max;
        }
    }
}

final class SearchFilter implements ListingFilter
{
    public function __construct(private readonly mixed $term)
    {
    }

    public function apply(array &$conditions, array &$params): void
    {
        $term = trim((string) $this->term);
        if ($term === '') {
            return;
        }

        $param = ':search_' . bin2hex(random_bytes(3));
        $conditions[] = '(l.title LIKE ' . $param . ' OR l.description LIKE ' . $param . ')';
        $params[$param] = '%' . $term . '%';
    }
}
