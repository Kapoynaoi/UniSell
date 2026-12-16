<?php

declare(strict_types=1);

namespace UniSell\Patterns\Structural\Proxy;

use UniSell\Core\HttpException;
use UniSell\Patterns\Structural\Bridge\ListingSource;

/**
 * STRUCTURAL PATTERN — PROXY
 * ============================================================================
 * Protection proxy: reads pass through, but update/delete first check that the
 * signed-in student owns the listing. The controller never talks to the raw
 * source for writes.
 */
final class SecuredListingSourceProxy implements ListingSource
{
    public function __construct(
        private readonly ListingSource $inner,
        private readonly ?array $user,
    ) {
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
        if ($this->user === null) {
            throw new HttpException(401, 'Sign in to continue.');
        }

        $data['sellerId'] = (int) $this->user['id'];
        return $this->inner->create($data);
    }

    public function update(int $id, array $data): array
    {
        $this->assertOwner($id);
        return $this->inner->update($id, $data);
    }

    public function delete(int $id): bool
    {
        $this->assertOwner($id);
        return $this->inner->delete($id);
    }

    public function count(array $criteria = []): int
    {
        return $this->inner->count($criteria);
    }

    private function assertOwner(int $id): void
    {
        if ($this->user === null) {
            throw new HttpException(401, 'Sign in to continue.');
        }

        $listing = $this->inner->find($id);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }

        if ((int) $listing['sellerId'] !== (int) $this->user['id']) {
            throw new HttpException(403, 'You can only manage your own listings.');
        }
    }
}
