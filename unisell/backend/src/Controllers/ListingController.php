<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\HttpException;
use UniSell\Core\Ownership;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Validator;
use UniSell\Support\Container;

/**
 * Listing CRUD (Weeks 8-10) with ownership checks (Week 11).
 */
final class ListingController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function index(Request $request): Response
    {
        $criteria = [
            'status' => $request->query('status'),
            'sellerId' => $request->query('sellerId'),
            'category' => $request->query('category'),
            'minPrice' => $request->query('minPrice'),
            'maxPrice' => $request->query('maxPrice'),
            'q' => $request->query('q'),
        ];

        $limit = (int) $request->query('limit', 0);
        $page = max(1, (int) $request->query('page', 1));
        $offset = (int) $request->query('offset', $limit > 0 ? ($page - 1) * $limit : 0);
        $sort = (string) $request->query('sort', 'newest');

        $listings = $this->container->listings->all($criteria, $limit, $offset, $sort);
        $total = $this->container->listings->count($criteria);

        return Response::json($listings)->withHeader('X-Total-Count', (string) $total);
    }

    public function show(Request $request, int $id): Response
    {
        $listing = $this->container->listings->find($id);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }

        return Response::json($listing);
    }

    public function store(Request $request): Response
    {
        $user = $request->requireUser();
        $data = $request->body;

        Validator::validateOrFail($data, [
            'title' => 'required|min:3|max:200',
            'description' => 'required|min:10',
            'price' => 'required|numeric',
            'category' => 'required',
            'condition' => 'required|in:New,Used',
            'meetupSpot' => 'required|max:100',
            'images' => 'array',
        ]);

        if ((float) $data['price'] < 0) {
            throw new HttpException(422, 'Price cannot be negative.');
        }

        $listing = $this->container->listingsFor($user)->create([
            'sellerId' => (int) $user['id'],
            'sellerName' => $user['name'],
            'sellerCourse' => $user['course'],
            'sellerYearLevel' => $user['yearLevel'],
            'title' => trim((string) $data['title']),
            'description' => trim((string) $data['description']),
            'price' => (float) $data['price'],
            'category' => (string) $data['category'],
            'condition' => (string) $data['condition'],
            'status' => 'available',
            'meetupSpot' => trim((string) $data['meetupSpot']),
            'image' => $data['image'] ?? null,
            'images' => $data['images'] ?? null,
            'imageSources' => $data['imageSources'] ?? null,
            'imageType' => $data['imageType'] ?? null,
        ]);

        $this->container->events->dispatch('listing.created', ['listing' => $listing, 'actor' => $user]);

        return Response::json($listing, 201);
    }

    public function update(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $listing = $this->container->listings->find($id);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }
        Ownership::listingApi($listing, $user);

        $data = $request->body;
        $rules = [];

        foreach (['title', 'description', 'price', 'category', 'condition', 'status', 'meetupSpot', 'images'] as $field) {
            if (array_key_exists($field, $data)) {
                $rules[$field] = match ($field) {
                    'title' => 'required|min:3|max:200',
                    'description' => 'required|min:10',
                    'price' => 'required|numeric',
                    'condition' => 'required|in:New,Used',
                    'status' => 'required|in:available,reserved,sold',
                    'meetupSpot' => 'required|max:100',
                    'images' => 'array',
                    default => 'required',
                };
            }
        }

        Validator::validateOrFail($data, $rules);

        if (array_key_exists('price', $data) && (float) $data['price'] < 0) {
            throw new HttpException(422, 'Price cannot be negative.');
        }

        $payload = [];
        foreach ([
            'title', 'description', 'price', 'category', 'condition', 'status',
            'meetupSpot', 'image', 'images', 'imageSources', 'imageType', 'soldAt',
        ] as $field) {
            if (array_key_exists($field, $data)) {
                $payload[$field] = $data[$field];
            }
        }

        $updated = $this->container->listingsFor($user)->update($id, $payload);
        $this->container->events->dispatch('listing.updated', ['listing' => $updated, 'actor' => $user]);

        return Response::json($updated);
    }

    public function destroy(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $listing = $this->container->listings->find($id);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }
        Ownership::listingApi($listing, $user);

        $this->container->listingsFor($user)->delete($id);
        $this->container->events->dispatch('listing.deleted', ['listing' => $listing, 'actor' => $user]);

        return Response::noContent();
    }

    public function sold(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $listing = $this->container->listings->find($id);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }
        Ownership::listingApi($listing, $user);

        $updated = $this->container->listingsFor($user)->update($id, [
            'status' => 'sold',
            'soldAt' => gmdate('Y-m-d H:i:s'),
        ]);

        $accepted = $this->container->reservations->findAcceptedForListing($id);
        $this->container->events->dispatch('listing.sold', [
            'listing' => $updated,
            'buyerId' => $accepted['buyerId'] ?? null,
            'actor' => $user,
        ]);

        return Response::json($updated);
    }
}
