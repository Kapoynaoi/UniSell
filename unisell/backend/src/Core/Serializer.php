<?php

declare(strict_types=1);

namespace UniSell\Core;

use DateTimeImmutable;
use DateTimeZone;

/**
 * Maps MySQL snake_case rows to the camelCase payloads the React Native app
 * already understands.
 */
final class Serializer
{
    public static function iso(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        try {
            $date = new DateTimeImmutable($value, new DateTimeZone('UTC'));
            return $date->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');
        } catch (\Throwable) {
            return null;
        }
    }

    public static function user(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'email' => (string) $row['email'],
            'course' => (string) ($row['course'] ?? ''),
            'yearLevel' => (string) ($row['year_level'] ?? ''),
            'studentId' => $row['student_id'] ?? null,
            'photo' => $row['photo'] ?? null,
            'isVerified' => (bool) ($row['is_verified'] ?? false),
            'role' => (string) ($row['role'] ?? 'student'),
            'authProvider' => (string) ($row['auth_provider'] ?? 'local'),
            'emailVerified' => (bool) ($row['email_verified'] ?? $row['is_verified'] ?? false),
            'isActive' => (bool) ($row['is_active'] ?? true),
        ];
    }

    public static function listing(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'title' => (string) $row['title'],
            'description' => (string) $row['description'],
            'price' => (float) $row['price'],
            'category' => (string) ($row['category_name'] ?? $row['category'] ?? ''),
            'condition' => (string) $row['condition'],
            'status' => (string) $row['status'],
            'image' => $row['image'] ?? null,
            'images' => self::jsonList($row['images'] ?? null),
            'imageSources' => self::jsonList($row['image_sources'] ?? null),
            'imageType' => $row['image_type'] ?? null,
            'sellerId' => (int) $row['seller_id'],
            'sellerName' => (string) $row['seller_name'],
            'sellerCourse' => (string) ($row['seller_course'] ?? ''),
            'sellerYearLevel' => (string) ($row['seller_year_level'] ?? ''),
            'meetupSpot' => (string) ($row['meetup_spot'] ?? ''),
            'createdAt' => self::iso($row['created_at'] ?? null),
            'soldAt' => self::iso($row['sold_at'] ?? null),
            'updatedAt' => self::iso($row['updated_at'] ?? null),
        ];
    }

    public static function reservation(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'listingId' => (int) $row['listing_id'],
            'buyerId' => (int) $row['buyer_id'],
            'sellerId' => (int) $row['seller_id'],
            'buyerName' => (string) $row['buyer_name'],
            'buyerCourse' => (string) ($row['buyer_course'] ?? ''),
            'buyerYearLevel' => (string) ($row['buyer_year_level'] ?? ''),
            'listingTitle' => (string) $row['listing_title'],
            'status' => (string) $row['status'],
            'meetupSpot' => (string) ($row['meetup_spot'] ?? ''),
            'meetupAt' => self::iso($row['meetup_at'] ?? null),
            'note' => $row['note'] ?? '',
            'createdAt' => self::iso($row['created_at'] ?? null),
            'updatedAt' => self::iso($row['updated_at'] ?? null),
            'sample' => (bool) ($row['is_sample'] ?? false),
        ];
    }

    public static function notification(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'userId' => (int) $row['user_id'],
            'title' => (string) $row['title'],
            'detail' => (string) $row['detail'],
            'tone' => (string) $row['tone'],
            'target' => (string) $row['target'],
            'listingId' => isset($row['listing_id']) ? (int) $row['listing_id'] : null,
            'reservationId' => isset($row['reservation_id']) ? (int) $row['reservation_id'] : null,
            'createdAt' => self::iso($row['created_at'] ?? null),
            'read' => (bool) ($row['is_read'] ?? false),
            'sample' => (bool) ($row['is_sample'] ?? false),
        ];
    }

    public static function chat(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'listingId' => (int) $row['listing_id'],
            'buyerId' => (int) $row['buyer_id'],
            'sellerId' => (int) $row['seller_id'],
            'buyerName' => (string) $row['buyer_name'],
            'sellerName' => (string) $row['seller_name'],
            'listingTitle' => (string) $row['listing_title'],
            'listingPrice' => (float) $row['listing_price'],
            'listingImage' => $row['listing_image'] ?? null,
            'listingCategory' => (string) ($row['category_name'] ?? $row['listing_category'] ?? ''),
            'listingStatus' => (string) ($row['listing_status'] ?? 'available'),
            'createdAt' => self::iso($row['created_at'] ?? null),
            'updatedAt' => self::iso($row['updated_at'] ?? null),
            'sample' => (bool) ($row['is_sample'] ?? false),
        ];
    }

    public static function chatMessage(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'chatId' => (int) $row['chat_id'],
            'senderId' => (int) $row['sender_id'],
            'body' => (string) $row['body'],
            'createdAt' => self::iso($row['created_at'] ?? null),
            'read' => (bool) ($row['is_read'] ?? false),
            'sample' => (bool) ($row['is_sample'] ?? false),
        ];
    }

    public static function review(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'listingId' => (int) $row['listing_id'],
            'reservationId' => (int) $row['reservation_id'],
            'reviewerId' => (int) $row['reviewer_id'],
            'reviewerName' => (string) $row['reviewer_name'],
            'revieweeId' => (int) $row['reviewee_id'],
            'revieweeName' => (string) $row['reviewee_name'],
            'rating' => (int) $row['rating'],
            'tags' => self::jsonList($row['tags'] ?? null),
            'comment' => (string) ($row['comment'] ?? ''),
            'createdAt' => self::iso($row['created_at'] ?? null),
            'sample' => (bool) ($row['is_sample'] ?? false),
        ];
    }

    public static function category(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'icon' => $row['icon'] ?? null,
        ];
    }

    /** @return array<int, mixed> */
    private static function jsonList(mixed $value): array
    {
        if (is_array($value)) {
            return $value;
        }

        if (is_string($value) && $value !== '') {
            $decoded = json_decode($value, true);
            return is_array($decoded) ? $decoded : [];
        }

        return [];
    }
}
