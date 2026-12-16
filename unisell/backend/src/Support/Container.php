<?php

declare(strict_types=1);

namespace UniSell\Support;

use UniSell\Patterns\Behavioral\Observer\ActivityLogObserver;
use UniSell\Patterns\Behavioral\Observer\EventDispatcher;
use UniSell\Patterns\Behavioral\Observer\NotificationObserver;
use UniSell\Patterns\Behavioral\Strategy\AuthManager;
use UniSell\Patterns\Behavioral\Strategy\BearerTokenStrategy;
use UniSell\Patterns\Behavioral\Strategy\SessionAuthStrategy;
use UniSell\Patterns\Structural\Bridge\ListingCatalog;
use UniSell\Patterns\Structural\Bridge\ListingCatalogFactory;
use UniSell\Patterns\Structural\Proxy\SecuredListingSourceProxy;
use UniSell\Repositories\CategoryRepository;
use UniSell\Repositories\ChatMessageRepository;
use UniSell\Repositories\ChatRepository;
use UniSell\Repositories\ListingRepository;
use UniSell\Repositories\NotificationRepository;
use UniSell\Repositories\RememberTokenRepository;
use UniSell\Repositories\ReservationRepository;
use UniSell\Repositories\ReviewRepository;
use UniSell\Repositories\UserRepository;

/**
 * Small service container. It wires repositories, the Bridge catalog, the
 * Observer dispatcher, and the Strategy-based authentication manager once.
 */
final class Container
{
    public UserRepository $users;
    public ListingCatalog $listings;
    public ReservationRepository $reservations;
    public ChatRepository $chats;
    public ChatMessageRepository $messages;
    public NotificationRepository $notifications;
    public ReviewRepository $reviews;
    public CategoryRepository $categories;
    public RememberTokenRepository $rememberTokens;
    public EventDispatcher $events;
    public AuthManager $auth;

    public function __construct()
    {
        $this->users = new UserRepository();
        $this->reservations = new ReservationRepository();
        $this->chats = new ChatRepository();
        $this->messages = new ChatMessageRepository();
        $this->notifications = new NotificationRepository();
        $this->reviews = new ReviewRepository();
        $this->categories = new CategoryRepository();
        $this->rememberTokens = new RememberTokenRepository();
        $this->listings = ListingCatalogFactory::make();

        $this->events = new EventDispatcher();
        $notificationObserver = new NotificationObserver($this->notifications);
        $activityObserver = new ActivityLogObserver();

        $notificationEvents = [
            'reservation.created',
            'reservation.accepted',
            'reservation.declined',
            'reservation.cancelled',
            'listing.sold',
            'review.created',
            'message.sent',
        ];

        foreach ($notificationEvents as $event) {
            $this->events->subscribe($event, $notificationObserver);
        }

        $allEvents = array_merge($notificationEvents, [
            'reservation.completed',
            'reservation.undone',
            'listing.created',
            'listing.updated',
            'listing.deleted',
            'auth.signup',
            'auth.login',
            'auth.logout',
        ]);

        foreach ($allEvents as $event) {
            $this->events->subscribe($event, $activityObserver);
        }

        $this->auth = new AuthManager([
            new BearerTokenStrategy($this->users),
            new SessionAuthStrategy($this->users, $this->rememberTokens),
        ]);
    }

    /**
     * Protection Proxy around the Bridge for one signed-in student. Reads pass
     * through; create/update/delete are checked by SecuredListingSourceProxy.
     */
    public function listingsFor(array $user): ListingCatalog
    {
        return new ListingCatalog(
            new SecuredListingSourceProxy($this->listings->source(), $user),
        );
    }
}
