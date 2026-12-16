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
 * Reviews for completed sales (Weeks 8-10 CRUD).
 */
final class ReviewController
{
    private const TAGS = ['On time', 'As described', 'Friendly', 'Fair price'];

    public function __construct(private readonly Container $container)
    {
    }

    public function index(Request $request): Response
    {
        $filters = [
            'revieweeId' => $request->query('revieweeId'),
            'reviewerId' => $request->query('reviewerId'),
            'listingId' => $request->query('listingId'),
            'reservationId' => $request->query('reservationId'),
        ];

        return Response::json($this->container->reviews->all($filters));
    }

    public function store(Request $request): Response
    {
        $user = $request->requireUser();
        $data = $request->body;

        Validator::validateOrFail($data, [
            'listingId' => 'required|int',
            'reservationId' => 'required|int',
            'rating' => 'required|int',
            'comment' => 'max:200',
            'tags' => 'array',
        ]);

        $rating = (int) $data['rating'];
        if ($rating < 1 || $rating > 5) {
            throw new HttpException(422, 'Choose a star rating before submitting your review.');
        }

        $listing = $this->container->listings->find((int) $data['listingId']);
        if ($listing === null) {
            throw new HttpException(404, 'This listing could not be found.');
        }

        $reservation = $this->container->reservations->find((int) $data['reservationId']);
        if ($reservation === null || (int) $reservation['listingId'] !== (int) $listing['id']) {
            throw new HttpException(404, 'This listing could not be found.');
        }

        $completed = $listing['status'] === 'sold' || $reservation['status'] === 'completed';
        if (!$completed) {
            throw new HttpException(409, 'Reviews open after a completed sale.');
        }

        Ownership::reservationParticipantApi($reservation, $user);

        $isBuyer = (int) $reservation['buyerId'] === (int) $user['id'];
        $revieweeId = $isBuyer ? (int) $reservation['sellerId'] : (int) $reservation['buyerId'];
        $revieweeName = $isBuyer ? (string) $listing['sellerName'] : (string) $reservation['buyerName'];

        if ($revieweeId === (int) $user['id']) {
            throw new HttpException(403, 'You cannot review yourself.');
        }

        if ($this->container->reviews->exists((int) $reservation['id'], (int) $user['id'])) {
            throw new HttpException(409, 'You already reviewed this sale.');
        }

        $tags = array_values(array_filter(
            is_array($data['tags'] ?? null) ? $data['tags'] : [],
            static fn ($tag): bool => in_array($tag, self::TAGS, true),
        ));

        $review = $this->container->reviews->create([
            'listingId' => (int) $listing['id'],
            'reservationId' => (int) $reservation['id'],
            'reviewerId' => (int) $user['id'],
            'reviewerName' => (string) $user['name'],
            'revieweeId' => $revieweeId,
            'revieweeName' => $revieweeName,
            'rating' => $rating,
            'tags' => $tags,
            'comment' => trim((string) ($data['comment'] ?? '')),
            'sample' => false,
        ]);

        $this->container->events->dispatch('review.created', [
            'review' => $review,
            'listing' => $listing,
            'actor' => $user,
        ]);

        return Response::json($review, 201);
    }
}
