<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\HttpException;
use UniSell\Core\Ownership;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Validator;
use UniSell\Patterns\Behavioral\Memento\ReservationCaretaker;
use UniSell\Patterns\Behavioral\Memento\ReservationMemento;
use UniSell\Patterns\Behavioral\State\ReservationStateFactory;
use UniSell\Support\Container;

/**
 * Reserve request lifecycle (Weeks 8-10 CRUD, Week 6-7 State + Memento).
 */
final class ReservationController
{
    private ReservationCaretaker $caretaker;

    public function __construct(private readonly Container $container)
    {
        $this->caretaker = new ReservationCaretaker();
    }

    public function index(Request $request): Response
    {
        $filters = [
            'buyerId' => $request->query('buyerId'),
            'sellerId' => $request->query('sellerId'),
            'listingId' => $request->query('listingId'),
            'status' => $request->query('status'),
        ];

        if ($request->user !== null) {
            $userId = (int) $request->user['id'];

            if (!empty($filters['buyerId']) && (int) $filters['buyerId'] !== $userId) {
                throw new HttpException(403, 'You can only view your own requests.');
            }

            if (!empty($filters['sellerId']) && (int) $filters['sellerId'] !== $userId) {
                throw new HttpException(403, 'You can only view requests for your own listings.');
            }

            if (empty($filters['buyerId']) && empty($filters['sellerId'])) {
                $filters['participantId'] = $userId;
            }
        }

        return Response::json($this->container->reservations->all($filters));
    }

    public function show(Request $request, int $id): Response
    {
        $reservation = $this->load($id);
        if ($request->user !== null) {
            Ownership::reservationParticipantApi($reservation, $request->user);
        }

        return Response::json($reservation);
    }

    public function store(Request $request): Response
    {
        $user = $request->requireUser();
        $data = $request->body;

        Validator::validateOrFail($data, [
            'listingId' => 'required|int',
            'meetupSpot' => 'required|max:100',
            'meetupAt' => 'required|date',
            'note' => 'max:1000',
        ]);

        $listing = $this->container->listings->find((int) $data['listingId']);
        if ($listing === null) {
            throw new HttpException(404, 'This item is no longer available to reserve.');
        }

        if ((int) $listing['sellerId'] === (int) $user['id']) {
            throw new HttpException(403, 'You cannot reserve your own listing.');
        }

        if ($listing['status'] !== 'available') {
            throw new HttpException(409, 'This item is no longer available to reserve.');
        }

        $existing = $this->container->reservations->findForBuyerAndListing(
            (int) $user['id'],
            (int) $listing['id'],
        );

        if ($existing !== null && in_array($existing['status'], ['pending', 'accepted'], true)) {
            throw new HttpException(409, 'You already have a pending or accepted request for this item.');
        }

        $reservation = $this->container->reservations->create([
            'listingId' => (int) $listing['id'],
            'buyerId' => (int) $user['id'],
            'sellerId' => (int) $listing['sellerId'],
            'buyerName' => $user['name'],
            'buyerCourse' => $user['course'],
            'buyerYearLevel' => $user['yearLevel'],
            'listingTitle' => $listing['title'],
            'status' => 'pending',
            'meetupSpot' => trim((string) $data['meetupSpot']),
            'meetupAt' => (string) $data['meetupAt'],
            'note' => trim((string) ($data['note'] ?? '')),
            'isSample' => 0,
        ]);

        $this->container->events->dispatch('reservation.created', [
            'reservation' => $reservation,
            'listing' => $listing,
            'actor' => $user,
        ]);

        return Response::json($reservation, 201);
    }

    public function patch(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $reservation = $this->load($id);
        Ownership::reservationParticipantApi($reservation, $user);

        $status = $request->input('status');
        if (is_string($status) && $status !== '') {
            return match ($status) {
                'accepted' => Response::json($this->acceptRequest($id, $user)),
                'declined' => Response::json($this->declineRequest($id, $user)),
                'cancelled' => Response::json($this->cancelRequest($id, $user)),
                'completed' => Response::json($this->completeRequest($id, $user)),
                default => throw new HttpException(422, 'That reserve status cannot be set here.'),
            };
        }

        $data = $request->body;
        Validator::validateOrFail($data, [
            'meetupSpot' => 'max:100',
            'meetupAt' => 'date',
            'note' => 'max:1000',
        ]);

        $updated = $this->container->reservations->update($id, $data);

        return Response::json($updated);
    }

    public function accept(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        return Response::json($this->acceptRequest($id, $user));
    }

    public function decline(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        return Response::json($this->declineRequest($id, $user));
    }

    public function cancel(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        return Response::json($this->cancelRequest($id, $user));
    }

    public function complete(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        return Response::json($this->completeRequest($id, $user));
    }

    public function undo(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $reservation = $this->load($id);
        Ownership::reservationParticipantApi($reservation, $user);

        $memento = $this->caretaker->pop($id);
        if ($memento === null) {
            throw new HttpException(409, 'There is no recent status change to undo.');
        }

        if (time() - $memento->savedAt > 600) {
            throw new HttpException(409, 'The undo window has expired.');
        }

        $updated = $this->container->reservations->updateStatus($id, $memento->reservationStatus);

        $listing = $this->container->listings->find($memento->listingId);
        if ($listing !== null && $listing['status'] !== 'sold') {
            $this->setListingStatus($memento->listingId, $memento->listingStatus);
        }

        $this->container->events->dispatch('reservation.undone', [
            'reservation' => $updated,
            'actor' => $user,
        ]);

        return Response::json($updated);
    }

    private function acceptRequest(int $id, array $user): array
    {
        $reservation = $this->load($id);
        Ownership::reservationSellerApi($reservation, $user);
        ReservationStateFactory::assertTransition($reservation['status'], 'accepted');

        if ($this->container->reservations->countAcceptedForListing((int) $reservation['listingId'], $id) > 0) {
            throw new HttpException(409, 'Another request is already accepted for this item.');
        }

        $listing = $this->container->listings->find((int) $reservation['listingId']);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }

        if ($listing['status'] === 'sold') {
            throw new HttpException(409, 'This item is already sold.');
        }

        $this->saveMemento($reservation, $listing);
        $updated = $this->container->reservations->updateStatus($id, 'accepted');
        $this->setListingStatus((int) $reservation['listingId'], 'reserved');

        $this->container->events->dispatch('reservation.accepted', [
            'reservation' => $updated,
            'listing' => $listing,
            'actor' => $user,
        ]);

        return $updated;
    }

    private function declineRequest(int $id, array $user): array
    {
        $reservation = $this->load($id);
        Ownership::reservationSellerApi($reservation, $user);
        ReservationStateFactory::assertTransition($reservation['status'], 'declined');

        $listing = $this->container->listings->find((int) $reservation['listingId']);
        $this->saveMemento($reservation, $listing);

        $updated = $this->container->reservations->updateStatus($id, 'declined');

        $this->container->events->dispatch('reservation.declined', [
            'reservation' => $updated,
            'listing' => $listing,
            'actor' => $user,
        ]);

        return $updated;
    }

    private function cancelRequest(int $id, array $user): array
    {
        $reservation = $this->load($id);
        Ownership::reservationBuyerApi($reservation, $user);
        ReservationStateFactory::assertTransition($reservation['status'], 'cancelled');

        $listing = $this->container->listings->find((int) $reservation['listingId']);
        $this->saveMemento($reservation, $listing);

        $updated = $this->container->reservations->updateStatus($id, 'cancelled');

        if (
            $listing !== null
            && $listing['status'] === 'reserved'
            && $this->container->reservations->countAcceptedForListing((int) $reservation['listingId'], $id) === 0
        ) {
            $this->setListingStatus((int) $reservation['listingId'], 'available');
        }

        $this->container->events->dispatch('reservation.cancelled', [
            'reservation' => $updated,
            'listing' => $listing,
            'actor' => $user,
        ]);

        return $updated;
    }

    private function completeRequest(int $id, array $user): array
    {
        $reservation = $this->load($id);
        Ownership::reservationSellerApi($reservation, $user);
        ReservationStateFactory::assertTransition($reservation['status'], 'completed');

        $this->saveMemento($reservation, $this->container->listings->find((int) $reservation['listingId']));
        $updated = $this->container->reservations->updateStatus($id, 'completed');

        $this->container->events->dispatch('reservation.completed', [
            'reservation' => $updated,
            'actor' => $user,
        ]);

        return $updated;
    }

    private function load(int $id): array
    {
        return $this->container->reservations->find($id)
            ?? throw new HttpException(404, 'Reserve request not found.');
    }

    private function saveMemento(array $reservation, ?array $listing): void
    {
        if ($listing === null) {
            return;
        }

        $this->caretaker->save(new ReservationMemento(
            (int) $reservation['id'],
            (string) $reservation['status'],
            (int) $reservation['listingId'],
            (string) $listing['status'],
            time(),
        ));
    }

    private function setListingStatus(int $listingId, string $status): void
    {
        $this->container->listings->update($listingId, [
            'status' => $status,
            'soldAt' => null,
        ]);
    }
}
