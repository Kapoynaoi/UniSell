-- ============================================================================
-- UniSell DOrSU — MySQL 8 Schema
-- ============================================================================
-- Database design for the UniSell campus marketplace (DOrSU students).
--
-- Tables
--   users             registered student accounts
--   categories        fixed marketplace categories
--   listings          items posted for sale
--   favorites         saved listings (one row per student + listing)
--   reservations      buyer requests to meet and buy a listing
--   chats             one conversation per listing + buyer
--   chat_messages     messages inside a chat
--   notifications     per-student marketplace updates
--   reviews           ratings left after a completed sale
--
-- Views
--   v_listings            listings joined with their category name
--   v_seller_stats        listing/sold counts and average rating per user
--   v_reservation_details reservations joined with the live listing status
--   v_chat_threads        chats with last message and unread counts
--
-- Demo data lives in `database.seed.sql`. Import order (PowerShell):
--   1. mysql -u root -p -P 3360 -e "source database.sql"
--   2. mysql -u root -p -P 3360 unisell -e "source database.seed.sql"
-- Add --default-character-set=utf8mb4 if your client is not UTF-8 by default.
--
-- Notes
--   * MySQL 8.0+ (uses CHECK constraints, JSON columns, FULLTEXT on InnoDB).
--   * Photo columns are LONGTEXT because the app stores compressed
--     `data:image/jpeg;base64,...` URIs for seller-uploaded photos.
--   * `condition` is a reserved word in MySQL, so it is always backticked.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================================
-- DATABASE
-- ============================================================================
CREATE DATABASE IF NOT EXISTS `unisell`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `unisell`;

-- Drop views first: they depend on the tables.
DROP VIEW IF EXISTS `v_chat_threads`;
DROP VIEW IF EXISTS `v_reservation_details`;
DROP VIEW IF EXISTS `v_seller_stats`;
DROP VIEW IF EXISTS `v_listings`;

-- Drop tables in child-to-parent order so the script can be re-run.
DROP TABLE IF EXISTS `reviews`;
DROP TABLE IF EXISTS `notifications`;
DROP TABLE IF EXISTS `chat_messages`;
DROP TABLE IF EXISTS `chats`;
DROP TABLE IF EXISTS `reservations`;
DROP TABLE IF EXISTS `favorites`;
DROP TABLE IF EXISTS `remember_tokens`;
DROP TABLE IF EXISTS `listings`;
DROP TABLE IF EXISTS `categories`;
DROP TABLE IF EXISTS `admin_allowlist`;
DROP TABLE IF EXISTS `users`;

-- ============================================================================
-- TABLE: users
-- Registered students. `password_hash` holds a password hash, never plaintext.
-- Profile fields are snapshotted into listings/reservations/chats/reviews so
-- old records keep rendering correctly after a profile edit.
-- ============================================================================
CREATE TABLE `users` (
  `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`           VARCHAR(100) NOT NULL,
  `email`          VARCHAR(255) NOT NULL,
  `password_hash`  VARCHAR(255) DEFAULT NULL COMMENT 'NULL for Google-only accounts',
  `google_sub`     VARCHAR(255) DEFAULT NULL COMMENT 'Verified Google OAuth subject ID',
  `auth_provider`  ENUM('local','google') NOT NULL DEFAULT 'local',
  `email_verified` TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Verified email claim',
  `role`           ENUM('student','admin') NOT NULL DEFAULT 'student',
  `is_active`      TINYINT(1)   NOT NULL DEFAULT 1,
  `course`         VARCHAR(50)  NOT NULL DEFAULT '',
  `year_level`     VARCHAR(20)  NOT NULL DEFAULT '',
  `student_id`     VARCHAR(30)  DEFAULT NULL,
  `photo`          LONGTEXT     DEFAULT NULL COMMENT 'Base64 data URI; NULL shows initials avatar',
  `is_verified`    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'DOrSU student verified',
  `created_at`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_email` (`email`),
  UNIQUE KEY `uk_users_google_sub` (`google_sub`),
  UNIQUE KEY `uk_users_student_id` (`student_id`),
  KEY `idx_users_role` (`role`),
  KEY `idx_users_course` (`course`),
  KEY `idx_users_year_level` (`year_level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: admin_allowlist
-- Explicitly authorized administrator emails allowed to sign in to the
-- Admin Dashboard via Google Sign-In (supports personal Gmail or custom email).
-- ============================================================================
CREATE TABLE `admin_allowlist` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email`      VARCHAR(255) NOT NULL,
  `note`       VARCHAR(255) DEFAULT NULL,
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                            ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_allowlist_email` (`email`),
  KEY `idx_admin_allowlist_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: remember_tokens
-- Week 17 persistent login. The cookie carries selector:validator; only the
-- selector and a SHA-256 hash of the validator are stored here.
-- ============================================================================
CREATE TABLE `remember_tokens` (
  `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`        INT UNSIGNED NOT NULL,
  `selector`       CHAR(24) NOT NULL,
  `validator_hash` CHAR(64) NOT NULL,
  `expires_at`     DATETIME NOT NULL,
  `created_at`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_remember_selector` (`selector`),
  KEY `idx_remember_user` (`user_id`),
  KEY `idx_remember_expires` (`expires_at`),
  CONSTRAINT `fk_remember_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: categories
-- Fixed reference data used by the Home/Search filter chips.
-- ============================================================================
CREATE TABLE `categories` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`       VARCHAR(50) NOT NULL,
  `icon`       VARCHAR(50) DEFAULT NULL COMMENT 'Ionicons name, e.g. book-outline',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: listings
-- Items for sale. The seller_* columns are denormalized snapshots matching
-- the app's Listing type; seller_id still enforces ownership.
-- ============================================================================
CREATE TABLE `listings` (
  `id`                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `seller_id`         INT UNSIGNED NOT NULL,
  `seller_name`       VARCHAR(100) NOT NULL,
  `seller_course`     VARCHAR(50)  NOT NULL DEFAULT '',
  `seller_year_level` VARCHAR(20)  NOT NULL DEFAULT '',
  `category_id`       INT UNSIGNED NOT NULL,
  `title`             VARCHAR(200) NOT NULL,
  `description`       TEXT         NOT NULL,
  `price`             DECIMAL(10,2) NOT NULL,
  `condition`         ENUM('New','Used') NOT NULL DEFAULT 'Used',
  `status`            ENUM('available','reserved','sold') NOT NULL DEFAULT 'available',
  `meetup_spot`       VARCHAR(100) NOT NULL,
  `image`             LONGTEXT     DEFAULT NULL COMMENT 'First photo (path or data URI)',
  `images`            JSON         DEFAULT NULL COMMENT 'Array of photo paths/data URIs',
  `image_sources`     JSON         DEFAULT NULL COMMENT 'Array of camera/gallery values',
  `image_type`        ENUM('sample','camera') DEFAULT NULL,
  `created_at`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `sold_at`           DATETIME(3)  DEFAULT NULL,
  `updated_at`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                   ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_listings_seller` (`seller_id`),
  KEY `idx_listings_category` (`category_id`),
  KEY `idx_listings_status` (`status`),
  KEY `idx_listings_created` (`created_at`),
  KEY `idx_listings_price` (`price`),
  FULLTEXT KEY `ft_listings_search` (`title`, `description`),
  CONSTRAINT `fk_listings_seller`
    FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_listings_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_listings_price` CHECK (`price` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: favorites
-- Students can save listings. The unique key prevents duplicates.
-- ============================================================================
CREATE TABLE `favorites` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`    INT UNSIGNED NOT NULL,
  `listing_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_favorites_user_listing` (`user_id`, `listing_id`),
  KEY `idx_favorites_listing` (`listing_id`),
  CONSTRAINT `fk_favorites_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_favorites_listing`
    FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: reservations
-- A buyer's request to meet and buy a listing. Listing and buyer fields are
-- snapshots so old requests still read correctly after edits.
-- ============================================================================
CREATE TABLE `reservations` (
  `id`                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `listing_id`        INT UNSIGNED NOT NULL,
  `buyer_id`          INT UNSIGNED NOT NULL,
  `seller_id`         INT UNSIGNED NOT NULL,
  `buyer_name`        VARCHAR(100) NOT NULL,
  `buyer_course`      VARCHAR(50)  NOT NULL DEFAULT '',
  `buyer_year_level`  VARCHAR(20)  NOT NULL DEFAULT '',
  `listing_title`     VARCHAR(200) NOT NULL,
  `status`            ENUM('pending','accepted','declined','cancelled','completed')
                      NOT NULL DEFAULT 'pending',
  `meetup_spot`       VARCHAR(100) NOT NULL,
  `meetup_at`         DATETIME(3)  NOT NULL,
  `note`              TEXT         DEFAULT NULL,
  `is_sample`         TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Seed/demo row',
  `created_at`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                   ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_reservations_listing` (`listing_id`),
  KEY `idx_reservations_buyer` (`buyer_id`),
  KEY `idx_reservations_seller` (`seller_id`),
  KEY `idx_reservations_status` (`status`),
  KEY `idx_reservations_meetup` (`meetup_at`),
  CONSTRAINT `fk_reservations_listing`
    FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reservations_buyer`
    FOREIGN KEY (`buyer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reservations_seller`
    FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: chats
-- Exactly one conversation per listing + buyer. Listing fields are snapshots
-- so the inbox still renders if the listing is edited or removed.
-- ============================================================================
CREATE TABLE `chats` (
  `id`               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `listing_id`       INT UNSIGNED NOT NULL,
  `buyer_id`         INT UNSIGNED NOT NULL,
  `seller_id`        INT UNSIGNED NOT NULL,
  `buyer_name`       VARCHAR(100) NOT NULL,
  `seller_name`      VARCHAR(100) NOT NULL,
  `listing_title`    VARCHAR(200) NOT NULL,
  `listing_price`    DECIMAL(10,2) NOT NULL,
  `listing_image`    LONGTEXT     DEFAULT NULL,
  `category_id`      INT UNSIGNED DEFAULT NULL,
  `listing_status`   ENUM('available','reserved','sold') NOT NULL DEFAULT 'available',
  `is_sample`        TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Seed/demo row',
  `created_at`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                  ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_chats_listing_buyer` (`listing_id`, `buyer_id`),
  KEY `idx_chats_buyer` (`buyer_id`),
  KEY `idx_chats_seller` (`seller_id`),
  KEY `idx_chats_updated` (`updated_at`),
  CONSTRAINT `fk_chats_listing`
    FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chats_buyer`
    FOREIGN KEY (`buyer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chats_seller`
    FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chats_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: chat_messages
-- Individual messages. `is_read` means the recipient has opened the chat.
-- ============================================================================
CREATE TABLE `chat_messages` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `chat_id`    INT UNSIGNED NOT NULL,
  `sender_id`  INT UNSIGNED NOT NULL,
  `body`       TEXT NOT NULL,
  `is_read`    TINYINT(1) NOT NULL DEFAULT 0,
  `is_sample`  TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Seed/demo row',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_chat_messages_chat` (`chat_id`, `created_at`),
  KEY `idx_chat_messages_sender` (`sender_id`),
  KEY `idx_chat_messages_unread` (`chat_id`, `is_read`),
  CONSTRAINT `fk_chat_messages_chat`
    FOREIGN KEY (`chat_id`) REFERENCES `chats` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chat_messages_sender`
    FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: notifications
-- One row per recipient. Tapping a card uses `target` + the optional ids.
-- ============================================================================
CREATE TABLE `notifications` (
  `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`        INT UNSIGNED NOT NULL,
  `title`          VARCHAR(200) NOT NULL,
  `detail`         TEXT NOT NULL,
  `tone`           ENUM('teal','green','amber','blue') NOT NULL DEFAULT 'teal',
  `target`         ENUM('listing','dashboard','shop','review','none') NOT NULL DEFAULT 'none',
  `listing_id`     INT UNSIGNED DEFAULT NULL,
  `reservation_id` INT UNSIGNED DEFAULT NULL,
  `is_read`        TINYINT(1) NOT NULL DEFAULT 0,
  `is_sample`      TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Seed/demo row',
  `created_at`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_notifications_user` (`user_id`, `is_read`),
  KEY `idx_notifications_created` (`created_at`),
  KEY `idx_notifications_listing` (`listing_id`),
  KEY `idx_notifications_reservation` (`reservation_id`),
  CONSTRAINT `fk_notifications_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notifications_listing`
    FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_notifications_reservation`
    FOREIGN KEY (`reservation_id`) REFERENCES `reservations` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TABLE: reviews
-- Both the buyer and the seller of a completed sale may review the other
-- party. The unique key stops the same student reviewing the same sale twice.
-- ============================================================================
CREATE TABLE `reviews` (
  `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `listing_id`     INT UNSIGNED NOT NULL,
  `reservation_id` INT UNSIGNED NOT NULL,
  `reviewer_id`    INT UNSIGNED NOT NULL,
  `reviewer_name`  VARCHAR(100) NOT NULL,
  `reviewee_id`    INT UNSIGNED NOT NULL,
  `reviewee_name`  VARCHAR(100) NOT NULL,
  `rating`         TINYINT UNSIGNED NOT NULL,
  `tags`           JSON DEFAULT NULL COMMENT 'Array such as ["On time","Friendly"]',
  `comment`        TEXT DEFAULT NULL,
  `is_sample`      TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Seed/demo row',
  `created_at`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_reviews_reservation_reviewer` (`reservation_id`, `reviewer_id`),
  KEY `idx_reviews_listing` (`listing_id`),
  KEY `idx_reviews_reviewee` (`reviewee_id`),
  KEY `idx_reviews_reviewer` (`reviewer_id`),
  KEY `idx_reviews_created` (`created_at`),
  CONSTRAINT `chk_reviews_rating` CHECK (`rating` BETWEEN 1 AND 5),
  CONSTRAINT `fk_reviews_listing`
    FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reviews_reservation`
    FOREIGN KEY (`reservation_id`) REFERENCES `reservations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reviews_reviewer`
    FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reviews_reviewee`
    FOREIGN KEY (`reviewee_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- REFERENCE DATA: categories
-- These six names match CATEGORIES in src/types/index.ts.
-- ============================================================================
INSERT INTO `categories` (`id`, `name`, `icon`) VALUES
  (1, 'Textbooks',  'book-outline'),
  (2, 'Uniforms',   'shirt-outline'),
  (3, 'Gadgets',    'hardware-chip-outline'),
  (4, 'Dorm Items', 'bed-outline'),
  (5, 'Food',       'fast-food-outline'),
  (6, 'Others',     'ellipsis-horizontal-circle-outline');

-- ============================================================================
-- VIEW: v_listings
-- Adds the category name and favorite count to each listing.
-- ============================================================================
CREATE VIEW `v_listings` AS
SELECT
  l.`id`,
  l.`title`,
  l.`description`,
  l.`price`,
  c.`name` AS `category`,
  l.`condition`,
  l.`status`,
  l.`image`,
  l.`images`,
  l.`image_sources`,
  l.`image_type`,
  l.`seller_id`,
  l.`seller_name`,
  l.`seller_course`,
  l.`seller_year_level`,
  l.`meetup_spot`,
  l.`created_at`,
  l.`sold_at`,
  l.`updated_at`,
  (SELECT COUNT(*) FROM `favorites` f WHERE f.`listing_id` = l.`id`) AS `favorite_count`
FROM `listings` l
JOIN `categories` c ON c.`id` = l.`category_id`;

-- ============================================================================
-- VIEW: v_seller_stats
-- Listing counts and average received rating per student.
-- ============================================================================
CREATE VIEW `v_seller_stats` AS
SELECT
  u.`id`   AS `seller_id`,
  u.`name` AS `seller_name`,
  (SELECT COUNT(*) FROM `listings` l WHERE l.`seller_id` = u.`id`) AS `listing_count`,
  (SELECT COUNT(*) FROM `listings` l
    WHERE l.`seller_id` = u.`id` AND l.`status` = 'sold') AS `sold_count`,
  (SELECT COUNT(*) FROM `reservations` r
    WHERE r.`seller_id` = u.`id` AND r.`status` = 'completed') AS `completed_sales`,
  (SELECT ROUND(AVG(r.`rating`), 2) FROM `reviews` r
    WHERE r.`reviewee_id` = u.`id`) AS `average_rating`,
  (SELECT COUNT(*) FROM `reviews` r WHERE r.`reviewee_id` = u.`id`) AS `review_count`
FROM `users` u;

-- ============================================================================
-- VIEW: v_reservation_details
-- Reservation snapshots plus the live listing price/status.
-- ============================================================================
CREATE VIEW `v_reservation_details` AS
SELECT
  r.*,
  c.`name` AS `listing_category`,
  l.`price` AS `listing_price`,
  l.`status` AS `listing_status`
FROM `reservations` r
JOIN `listings` l ON l.`id` = r.`listing_id`
JOIN `categories` c ON c.`id` = l.`category_id`;

-- ============================================================================
-- VIEW: v_chat_threads
-- Inbox rows. Unread counts are split per viewer because the same row is read
-- by either the buyer or the seller.
-- ============================================================================
CREATE VIEW `v_chat_threads` AS
SELECT
  ch.`id`,
  ch.`listing_id`,
  ch.`buyer_id`,
  ch.`seller_id`,
  ch.`buyer_name`,
  ch.`seller_name`,
  ch.`listing_title`,
  ch.`listing_price`,
  ch.`listing_image`,
  c.`name` AS `listing_category`,
  ch.`listing_status`,
  ch.`created_at`,
  ch.`updated_at`,
  (SELECT m.`body` FROM `chat_messages` m
    WHERE m.`chat_id` = ch.`id`
    ORDER BY m.`created_at` DESC, m.`id` DESC LIMIT 1) AS `last_message`,
  (SELECT m.`created_at` FROM `chat_messages` m
    WHERE m.`chat_id` = ch.`id`
    ORDER BY m.`created_at` DESC, m.`id` DESC LIMIT 1) AS `last_message_at`,
  (SELECT COUNT(*) FROM `chat_messages` m
    WHERE m.`chat_id` = ch.`id`
      AND m.`sender_id` <> ch.`buyer_id`
      AND m.`is_read` = 0) AS `unread_for_buyer`,
  (SELECT COUNT(*) FROM `chat_messages` m
    WHERE m.`chat_id` = ch.`id`
      AND m.`sender_id` <> ch.`seller_id`
      AND m.`is_read` = 0) AS `unread_for_seller`
FROM `chats` ch
LEFT JOIN `categories` c ON c.`id` = ch.`category_id`;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
