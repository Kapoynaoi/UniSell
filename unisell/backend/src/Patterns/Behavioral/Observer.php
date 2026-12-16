<?php

declare(strict_types=1);

namespace UniSell\Patterns\Behavioral\Observer;

use UniSell\Core\Config;
use UniSell\Repositories\NotificationRepository;

/**
 * BEHAVIORAL PATTERN — OBSERVER
 * ============================================================================
 * Reservation, listing and review actions publish domain events. Observers
 * react without the controller knowing who is listening:
 *   - NotificationObserver writes the in-app notification row.
 *   - ActivityLogObserver appends an audit line to storage/logs/events.log.
 */
interface Observer
{
    /** @param array<string, mixed> $payload */
    public function update(string $event, array $payload): void;
}

final class EventDispatcher
{
    /** @var array<string, array<int, Observer>> */
    private array $observers = [];

    public function subscribe(string $event, Observer $observer): void
    {
        $this->observers[$event][] = $observer;
    }

    /** @param array<string, mixed> $payload */
    public function dispatch(string $event, array $payload = []): void
    {
        foreach ($this->observers[$event] ?? [] as $observer) {
            $observer->update($event, $payload);
        }
    }
}

final class NotificationObserver implements Observer
{
    public function __construct(private readonly NotificationRepository $notifications)
    {
    }

    public function update(string $event, array $payload): void
    {
        match ($event) {
            'reservation.created' => $this->reservationCreated($payload),
            'reservation.accepted' => $this->reservationAccepted($payload),
            'reservation.declined' => $this->reservationDeclined($payload),
            'reservation.cancelled' => $this->reservationCancelled($payload),
            'listing.sold' => $this->listingSold($payload),
            'review.created' => $this->reviewCreated($payload),
            'message.sent' => $this->messageSent($payload),
            default => null,
        };
    }

    private function reservationCreated(array $payload): void
    {
        $reservation = $payload['reservation'];
        $listing = $payload['listing'];

        $this->notifications->create([
            'userId' => (int) $reservation['sellerId'],
            'title' => $reservation['buyerName'] . ' sent a reserve request',
            'detail' => 'Review the requested meetup details.',
            'tone' => 'teal',
            'target' => 'listing',
            'listingId' => (int) $listing['id'],
            'reservationId' => (int) $reservation['id'],
        ]);
    }

    private function reservationAccepted(array $payload): void
    {
        $reservation = $payload['reservation'];
        $listing = $payload['listing'];
        $actor = $payload['actor'];

        $this->notifications->create([
            'userId' => (int) $reservation['buyerId'],
            'title' => 'Your reserve was accepted',
            'detail' => $actor['name'] . ' accepted your ' . $listing['title'] . ' request.',
            'tone' => 'green',
            'target' => 'listing',
            'listingId' => (int) $listing['id'],
            'reservationId' => (int) $reservation['id'],
        ]);
    }

    private function reservationDeclined(array $payload): void
    {
        $reservation = $payload['reservation'];
        $actor = $payload['actor'];

        $this->notifications->create([
            'userId' => (int) $reservation['buyerId'],
            'title' => 'Reserve request declined',
            'detail' => $actor['name'] . ' declined your ' . $reservation['listingTitle'] . ' request.',
            'tone' => 'amber',
            'target' => 'listing',
            'listingId' => (int) $reservation['listingId'],
            'reservationId' => (int) $reservation['id'],
        ]);
    }

    private function reservationCancelled(array $payload): void
    {
        $reservation = $payload['reservation'];
        $actor = $payload['actor'];

        $this->notifications->create([
            'userId' => (int) $reservation['sellerId'],
            'title' => 'Reserve request cancelled',
            'detail' => $actor['name'] . ' cancelled their ' . $reservation['listingTitle'] . ' request.',
            'tone' => 'amber',
            'target' => 'listing',
            'listingId' => (int) $reservation['listingId'],
            'reservationId' => (int) $reservation['id'],
        ]);
    }

    private function listingSold(array $payload): void
    {
        $listing = $payload['listing'];
        $buyerId = $payload['buyerId'] ?? null;
        if (!$buyerId) {
            return;
        }

        $this->notifications->create([
            'userId' => (int) $buyerId,
            'title' => 'Item marked as sold',
            'detail' => $listing['title'] . ' was handed over by ' . $listing['sellerName'] . '. You can now leave a review.',
            'tone' => 'green',
            'target' => 'review',
            'listingId' => (int) $listing['id'],
        ]);
    }

    private function reviewCreated(array $payload): void
    {
        $review = $payload['review'];
        $listing = $payload['listing'];
        $stars = (int) $review['rating'] === 1 ? 'star' : 'stars';

        $this->notifications->create([
            'userId' => (int) $review['revieweeId'],
            'title' => 'New review received',
            'detail' => $review['reviewerName'] . ' gave you ' . $review['rating'] . ' ' . $stars . ' for ' . $listing['title'] . '.',
            'tone' => 'blue',
            'target' => 'shop',
            'listingId' => (int) $listing['id'],
        ]);
    }

    private function messageSent(array $payload): void
    {
        $chat = $payload['chat'];
        $message = $payload['message'];
        $recipientId = (int) $payload['recipientId'];
        $senderName = (string) $payload['senderName'];

        $this->notifications->create([
            'userId' => $recipientId,
            'title' => 'New message from ' . $senderName,
            'detail' => mb_strimwidth($message['body'], 0, 90, '...'),
            'tone' => 'blue',
            'target' => 'shop',
            'listingId' => (int) $chat['listingId'],
        ]);
    }
}

final class ActivityLogObserver implements Observer
{
    public function update(string $event, array $payload): void
    {
        $dir = __DIR__ . '/../../../storage/logs';
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        $line = sprintf(
            "[%s] %s %s\n",
            gmdate('c'),
            $event,
            json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        );

        @file_put_contents($dir . '/events.log', $line, FILE_APPEND | LOCK_EX);
    }
}
