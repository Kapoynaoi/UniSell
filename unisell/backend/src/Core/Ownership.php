<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * Row-level ownership rules shared by controllers and the secured proxy.
 */
final class Ownership
{
    public static function listing(array $listing, array $user): void
    {
        if ((int) $listing['seller_id'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only manage your own listings.');
        }
    }

    /** Ownership check for a serialized API listing (sellerId instead of seller_id). */
    public static function listingApi(array $listing, array $user): void
    {
        if ((int) $listing['sellerId'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only manage your own listings.');
        }
    }

    public static function reservationSeller(array $reservation, array $user): void
    {
        if ((int) $reservation['seller_id'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only manage requests for your own listings.');
        }
    }

    public static function reservationBuyer(array $reservation, array $user): void
    {
        if ((int) $reservation['buyer_id'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only cancel your own reserve requests.');
        }
    }

    public static function reservationParticipant(array $reservation, array $user): void
    {
        $id = (int) $user['id'];
        if ((int) $reservation['buyer_id'] !== $id && (int) $reservation['seller_id'] !== $id) {
            throw new HttpException(403, 'You are not part of this reservation.');
        }
    }

    public static function reservationSellerApi(array $reservation, array $user): void
    {
        if ((int) $reservation['sellerId'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only manage requests for your own listings.');
        }
    }

    public static function reservationBuyerApi(array $reservation, array $user): void
    {
        if ((int) $reservation['buyerId'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only cancel your own reserve requests.');
        }
    }

    public static function reservationParticipantApi(array $reservation, array $user): void
    {
        $id = (int) $user['id'];
        if ((int) $reservation['buyerId'] !== $id && (int) $reservation['sellerId'] !== $id) {
            throw new HttpException(403, 'You are not part of this reservation.');
        }
    }

    public static function chatParticipant(array $chat, array $user): void
    {
        $id = (int) $user['id'];
        if ((int) $chat['buyer_id'] !== $id && (int) $chat['seller_id'] !== $id) {
            throw new HttpException(403, 'You can only open your own conversations.');
        }
    }

    public static function chatParticipantApi(array $chat, array $user): void
    {
        $id = (int) $user['id'];
        if ((int) $chat['buyerId'] !== $id && (int) $chat['sellerId'] !== $id) {
            throw new HttpException(403, 'You can only open your own conversations.');
        }
    }

    public static function notification(array $notification, array $user): void
    {
        if ((int) $notification['user_id'] !== (int) $user['id']) {
            throw new HttpException(403, 'You can only manage your own notifications.');
        }
    }
}
