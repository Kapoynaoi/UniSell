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

-- ============================================================================
-- UniSell DOrSU — MySQL demo data
-- ============================================================================
-- Generated from: server/db.seed.json
-- Generator: scripts/build-db-seed.js (run: npm run db:seed:sql)
--
-- Import after database.sql (PowerShell):
--   mysql -u root -p -P 3360 --default-character-set=utf8mb4 unisell -e "source database.seed.sql"
--
-- Demo login for every seeded student: password "unisell123"
-- (stored as SHA2 hash for sample data only; use bcrypt/Argon2 in production).
-- ============================================================================

USE `unisell`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

START TRANSACTION;

-- Clear previous demo data (child tables first, then parents).
DELETE FROM `reviews`;
ALTER TABLE `reviews` AUTO_INCREMENT = 1;
DELETE FROM `notifications`;
ALTER TABLE `notifications` AUTO_INCREMENT = 1;
DELETE FROM `chat_messages`;
ALTER TABLE `chat_messages` AUTO_INCREMENT = 1;
DELETE FROM `chats`;
ALTER TABLE `chats` AUTO_INCREMENT = 1;
DELETE FROM `reservations`;
ALTER TABLE `reservations` AUTO_INCREMENT = 1;
DELETE FROM `favorites`;
ALTER TABLE `favorites` AUTO_INCREMENT = 1;
DELETE FROM `listings`;
ALTER TABLE `listings` AUTO_INCREMENT = 1;
DELETE FROM `users`;
ALTER TABLE `users` AUTO_INCREMENT = 1;

-- users
INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `course`, `year_level`, `student_id`, `photo`, `is_verified`) VALUES
  (1, 'Mika Santos', 'mika.santos@dorsu.edu.ph', SHA2('unisell123', 256), 'BSIT', '3rd Year', '2022-0417', NULL, 1),
  (2, 'Jun Reyes', 'jun.reyes@dorsu.edu.ph', SHA2('unisell123', 256), 'BSED', '4th Year', '2021-1180', NULL, 1),
  (3, 'Ana Dela Cruz', 'ana.delacruz@dorsu.edu.ph', SHA2('unisell123', 256), 'BSBA', '4th Year', '2021-0932', NULL, 1),
  (4, 'Carlo Mendoza', 'carlo.mendoza@dorsu.edu.ph', SHA2('unisell123', 256), 'BSCS', '2nd Year', '2023-0745', NULL, 1);

-- listings
INSERT INTO `listings` (`id`, `seller_id`, `seller_name`, `seller_course`, `seller_year_level`, `category_id`, `title`, `description`, `price`, `condition`, `status`, `meetup_spot`, `image`, `images`, `image_sources`, `image_type`, `created_at`, `sold_at`, `updated_at`) VALUES
  (1, 2, 'Jun Reyes', 'BSED', '4th Year', 1, 'Calculus: Early Transcendentals (8th Edition)', 'Stewart''s 8th edition. Complete pages, no heavy annotations. Slight cover wear from daily use.', 450, 'Used', 'available', 'Main Library Lobby', '/images/01-calculus-early-transcendentals-8th-edition.jpg', '["/images/01-calculus-early-transcendentals-8th-edition.jpg"]', NULL, 'sample', '2026-10-21 09:15:00.000', NULL, '2026-10-21 09:15:00.000'),
  (2, 1, 'Mika Santos', 'BSIT', '3rd Year', 2, 'DOrSU PE Uniform (Medium)', 'Official PE uniform, medium size. Washed and ready to wear. No stains or tears.', 250, 'Used', 'reserved', 'PE Building Entrance', '/images/02-dorsu-pe-uniform-medium.jpg', '["/images/02-dorsu-pe-uniform-medium.jpg"]', NULL, 'sample', '2026-10-20 14:40:00.000', NULL, '2026-10-20 14:40:00.000'),
  (3, 4, 'Carlo Mendoza', 'BSCS', '2nd Year', 3, 'TI-84 Plus CE Graphing Calculator', 'Works perfectly, includes charging cable. Great for engineering and statistics subjects.', 1800, 'Used', 'available', 'IT Building Lobby', '/images/03-ti-84-plus-ce-graphing-calculator.jpg', '["/images/03-ti-84-plus-ce-graphing-calculator.jpg"]', NULL, 'sample', '2026-10-19 10:05:00.000', NULL, '2026-10-19 10:05:00.000'),
  (4, 3, 'Ana Dela Cruz', 'BSBA', '4th Year', 2, 'Laboratory Gown (Small)', 'Brand new lab gown, size small. Bought an extra one by mistake.', 300, 'New', 'sold', 'Science Building', '/images/04-laboratory-gown-small.jpg', '["/images/04-laboratory-gown-small.jpg"]', NULL, 'sample', '2026-10-18 16:20:00.000', NULL, '2026-10-18 16:20:00.000'),
  (5, 1, 'Mika Santos', 'BSIT', '3rd Year', 5, 'Homemade Brownies (Box of 6)', 'Fudgy brownies baked on the same day. Perfect for study sessions. Order a day ahead.', 180, 'New', 'available', 'Main Gate', '/images/05-homemade-brownies-box-of-6.jpg', '["/images/05-homemade-brownies-box-of-6.jpg"]', NULL, 'sample', '2026-10-21 07:50:00.000', NULL, '2026-10-21 07:50:00.000'),
  (6, 4, 'Carlo Mendoza', 'BSCS', '2nd Year', 4, 'Electric Fan (12 inch, dorm size)', 'Quiet 12-inch desk fan with three speeds. Used for one semester only.', 550, 'Used', 'available', 'Dormitory Gate', '/images/06-electric-fan-12-inch-dorm-size.jpg', '["/images/06-electric-fan-12-inch-dorm-size.jpg"]', NULL, 'sample', '2026-10-20 18:10:00.000', NULL, '2026-10-20 18:10:00.000'),
  (7, 3, 'Ana Dela Cruz', 'BSBA', '4th Year', 1, 'Fundamentals of Nursing (11th Edition)', 'Hardcover nursing textbook. Minimal highlighting on the first five chapters.', 620, 'Used', 'available', 'Nursing Building', '/images/07-fundamentals-of-nursing-11th-edition.jpg', '["/images/07-fundamentals-of-nursing-11th-edition.jpg"]', NULL, 'sample', '2026-10-19 13:35:00.000', NULL, '2026-10-19 13:35:00.000'),
  (8, 3, 'Ana Dela Cruz', 'BSBA', '4th Year', 3, 'Casio fx-991EX Scientific Calculator', 'Fully working with slide cover. Required model for most DOrSU math subjects.', 650, 'Used', 'available', 'Admin Building', '/images/08-casio-fx-991ex-scientific-calculator.jpg', '["/images/08-casio-fx-991ex-scientific-calculator.jpg"]', NULL, 'sample', '2026-10-17 11:25:00.000', NULL, '2026-10-17 11:25:00.000'),
  (9, 2, 'Jun Reyes', 'BSED', '4th Year', 6, 'DOrSU Lanyard with ID Case', 'New official-style DOrSU lanyard with a clear ID case. Two pieces available.', 60, 'New', 'available', 'Student Center', '/images/09-dorsu-lanyard-with-id-case.jpg', '["/images/09-dorsu-lanyard-with-id-case.jpg"]', NULL, 'sample', '2026-10-21 12:00:00.000', NULL, '2026-10-21 12:00:00.000'),
  (10, 1, 'Mika Santos', 'BSIT', '3rd Year', 1, 'IT Fundamentals Review Notes (Photocopy)', 'Complete photocopied review notes for IT Fundamentals. Clear print, bound with staples.', 120, 'Used', 'available', 'IT Building Lobby', '/images/10-it-fundamentals-review-notes-photocopy.jpg', '["/images/10-it-fundamentals-review-notes-photocopy.jpg"]', NULL, 'sample', '2026-10-16 15:45:00.000', NULL, '2026-10-16 15:45:00.000'),
  (11, 4, 'Carlo Mendoza', 'BSCS', '2nd Year', 4, 'Mini Rice Cooker (1.2L)', 'Compact rice cooker with steamer tray. Clean and fully functional.', 700, 'Used', 'reserved', 'Dormitory Gate', '/images/11-mini-rice-cooker-1-2l.jpg', '["/images/11-mini-rice-cooker-1-2l.jpg"]', NULL, 'sample', '2026-10-15 09:30:00.000', NULL, '2026-10-15 09:30:00.000'),
  (12, 2, 'Jun Reyes', 'BSED', '4th Year', 6, 'Poster / Tarpaulin Printing (per sq ft)', 'Affordable tarpaulin printing for org events and class projects. Same-day for small orders.', 25, 'New', 'available', 'Student Center', '/images/12-poster-tarpaulin-printing-per-sq-ft.jpg', '["/images/12-poster-tarpaulin-printing-per-sq-ft.jpg"]', NULL, 'sample', '2026-10-14 11:10:00.000', NULL, '2026-10-14 11:10:00.000'),
  (13, 3, 'Ana Dela Cruz', 'BSBA', '4th Year', 2, 'PE Shoes (Size 7, White)', 'White rubber shoes, size 7. Lightly used for PE classes only.', 350, 'Used', 'available', 'Gymnasium', '/images/13-pe-shoes-size-7-white.jpg', '["/images/13-pe-shoes-size-7-white.jpg"]', NULL, 'sample', '2026-10-13 16:55:00.000', NULL, '2026-10-13 16:55:00.000'),
  (14, 1, 'Mika Santos', 'BSIT', '3rd Year', 4, 'Desk Lamp with USB Port', 'Adjustable LED desk lamp with a USB charging port. Great for late-night reviews.', 220, 'Used', 'available', 'Dormitory Gate', '/images/14-desk-lamp-with-usb-port.jpg', '["/images/14-desk-lamp-with-usb-port.jpg"]', NULL, 'sample', '2026-10-12 20:05:00.000', NULL, '2026-10-12 20:05:00.000'),
  (15, 4, 'Carlo Mendoza', 'BSCS', '2nd Year', 3, 'Arduino Uno Starter Kit', 'Complete starter kit with breadboard, jumper wires, LEDs and sensors. Used once for a project.', 900, 'Used', 'available', 'IT Building Lobby', '/images/15-arduino-uno-starter-kit.jpg', '["/images/15-arduino-uno-starter-kit.jpg"]', NULL, 'sample', '2026-10-11 14:00:00.000', NULL, '2026-10-11 14:00:00.000'),
  (16, 2, 'Jun Reyes', 'BSED', '4th Year', 1, 'Accounting Workbook (Brand New)', 'Unused accounting workbook for first-year students. No writing or torn pages.', 280, 'New', 'available', 'College of Business', '/images/16-accounting-workbook-brand-new.jpg', '["/images/16-accounting-workbook-brand-new.jpg"]', NULL, 'sample', '2026-10-10 10:40:00.000', NULL, '2026-10-10 10:40:00.000'),
  (17, 3, 'Ana Dela Cruz', 'BSBA', '4th Year', 5, 'Iced Coffee Beans (250g, Local Roast)', 'Freshly roasted local coffee beans, medium grind. Sealed bag, good for iced coffee.', 320, 'New', 'available', 'Main Gate', '/images/17-iced-coffee-beans-250g-local-roast.jpg', '["/images/17-iced-coffee-beans-250g-local-roast.jpg"]', NULL, 'sample', '2026-10-09 08:20:00.000', NULL, '2026-10-09 08:20:00.000'),
  (18, 4, 'Carlo Mendoza', 'BSCS', '2nd Year', 4, 'Extension Cord (4 sockets, 3m)', 'Heavy-duty extension cord with four sockets and a 3-metre cable. Tested and working.', 180, 'Used', 'available', 'Dormitory Gate', '/images/18-extension-cord-4-sockets-3m.jpg', '["/images/18-extension-cord-4-sockets-3m.jpg"]', NULL, 'sample', '2026-10-08 17:15:00.000', NULL, '2026-10-08 17:15:00.000');

-- reservations
INSERT INTO `reservations` (`id`, `listing_id`, `buyer_id`, `seller_id`, `buyer_name`, `buyer_course`, `buyer_year_level`, `listing_title`, `status`, `meetup_spot`, `meetup_at`, `note`, `is_sample`, `created_at`, `updated_at`) VALUES
  (1, 1, 4, 2, 'Carlo Mendoza', 'BSCS', '2nd Year', 'Calculus: Early Transcendentals (8th Edition)', 'pending', 'Main Library Lobby', '2026-11-12 06:00:00.000', 'Can meet after my 3 PM class.', 1, '2026-11-10 02:10:00.000', '2026-11-10 02:10:00.000'),
  (2, 6, 1, 4, 'Mika Santos', 'BSIT', '3rd Year', 'Electric Fan (12 inch, dorm size)', 'pending', 'Dormitory Gate', '2026-11-11 04:00:00.000', 'I can pick it up at lunch.', 1, '2026-11-10 01:30:00.000', '2026-11-10 01:30:00.000'),
  (3, 3, 2, 4, 'Jun Reyes', 'BSED', '4th Year', 'TI-84 Plus CE Graphing Calculator', 'pending', 'IT Building Lobby', '2026-11-13 08:00:00.000', NULL, 1, '2026-11-09 09:15:00.000', '2026-11-09 09:15:00.000'),
  (4, 2, 3, 1, 'Ana Dela Cruz', 'BSBA', '4th Year', 'DOrSU PE Uniform (Medium)', 'accepted', 'PE Building Entrance', '2026-11-11 06:00:00.000', NULL, 1, '2026-11-08 03:00:00.000', '2026-11-09 02:00:00.000'),
  (5, 5, 4, 1, 'Carlo Mendoza', 'BSCS', '2nd Year', 'Homemade Brownies (Box of 6)', 'declined', 'Main Gate', '2026-11-07 04:00:00.000', NULL, 1, '2026-11-06 02:00:00.000', '2026-11-06 05:00:00.000'),
  (6, 4, 4, 3, 'Carlo Mendoza', 'BSCS', '2nd Year', 'Laboratory Gown (Small)', 'completed', 'Science Building', '2026-10-20 06:00:00.000', NULL, 1, '2026-10-18 02:00:00.000', '2026-10-20 07:00:00.000');

-- chats
INSERT INTO `chats` (`id`, `listing_id`, `buyer_id`, `seller_id`, `buyer_name`, `seller_name`, `listing_title`, `listing_price`, `listing_image`, `category_id`, `listing_status`, `is_sample`, `created_at`, `updated_at`) VALUES
  (1, 5, 4, 1, 'Carlo Mendoza', 'Mika Santos', 'Homemade Brownies (Box of 6)', 180, '/images/05-homemade-brownies-box-of-6.jpg', 5, 'available', 1, '2026-11-12 02:30:00.000', '2026-11-12 02:38:00.000'),
  (2, 1, 4, 2, 'Carlo Mendoza', 'Jun Reyes', 'Calculus: Early Transcendentals (8th Edition)', 450, '/images/01-calculus-early-transcendentals-8th-edition.jpg', 1, 'available', 1, '2026-11-11 06:10:00.000', '2026-11-11 06:20:00.000'),
  (3, 6, 1, 4, 'Mika Santos', 'Carlo Mendoza', 'Electric Fan (12 inch, dorm size)', 550, '/images/06-electric-fan-12-inch-dorm-size.jpg', 4, 'available', 1, '2026-11-10 01:30:00.000', '2026-11-10 01:50:00.000'),
  (4, 3, 2, 4, 'Jun Reyes', 'Carlo Mendoza', 'TI-84 Plus CE Graphing Calculator', 1800, '/images/03-ti-84-plus-ce-graphing-calculator.jpg', 3, 'available', 1, '2026-11-10 08:30:00.000', '2026-11-10 09:15:00.000'),
  (5, 4, 4, 3, 'Carlo Mendoza', 'Ana Dela Cruz', 'Laboratory Gown (Small)', 300, '/images/04-laboratory-gown-small.jpg', 2, 'sold', 1, '2026-10-18 02:10:00.000', '2026-10-20 07:10:00.000'),
  (6, 11, 3, 4, 'Ana Dela Cruz', 'Carlo Mendoza', 'Mini Rice Cooker (1.2L)', 700, '/images/11-mini-rice-cooker-1-2l.jpg', 4, 'reserved', 1, '2026-11-09 03:00:00.000', '2026-11-10 04:00:00.000');

-- chat_messages
INSERT INTO `chat_messages` (`id`, `chat_id`, `sender_id`, `body`, `is_read`, `is_sample`, `created_at`) VALUES
  (1, 1, 4, 'Hi! Are the brownies still available?', 1, 1, '2026-11-12 02:34:00.000'),
  (2, 1, 1, 'Yes, I still have boxes available today.', 0, 1, '2026-11-12 02:38:00.000'),
  (3, 2, 4, 'Hi, is the Calculus book still available?', 1, 1, '2026-11-11 06:12:00.000'),
  (4, 2, 2, 'The book is still in good condition.', 0, 1, '2026-11-11 06:20:00.000'),
  (5, 3, 1, 'Hi! Is the electric fan still available?', 1, 1, '2026-11-10 01:32:00.000'),
  (6, 3, 4, 'Yes, it''s still available. You can reserve it.', 1, 1, '2026-11-10 01:40:00.000'),
  (7, 3, 1, 'I sent a reserve request. See you at the Dormitory Gate!', 1, 1, '2026-11-10 01:50:00.000'),
  (8, 4, 2, 'Hi, is the calculator still available?', 1, 1, '2026-11-10 08:32:00.000'),
  (9, 4, 4, 'Yes. I can meet at the IT Building Lobby.', 1, 1, '2026-11-10 08:40:00.000'),
  (10, 4, 2, 'Perfect. I''ll bring exact cash.', 1, 1, '2026-11-10 09:15:00.000'),
  (11, 5, 4, 'Hi! I''d like to buy the lab gown.', 1, 1, '2026-10-18 02:12:00.000'),
  (12, 5, 3, 'Sure, it''s still available.', 1, 1, '2026-10-18 02:20:00.000'),
  (13, 5, 4, 'Thank you for the smooth meetup!', 1, 1, '2026-10-20 07:10:00.000'),
  (14, 6, 3, 'Is the rice cooker still available?', 1, 1, '2026-11-09 03:02:00.000'),
  (15, 6, 4, 'Yes, I can hold it for you until Friday.', 1, 1, '2026-11-09 03:10:00.000'),
  (16, 6, 3, 'Thank you! I''ll pick it up after class.', 1, 1, '2026-11-10 04:00:00.000');

-- notifications
INSERT INTO `notifications` (`id`, `user_id`, `title`, `detail`, `tone`, `target`, `listing_id`, `reservation_id`, `is_read`, `is_sample`, `created_at`) VALUES
  (1, 4, 'Mika Santos sent a reserve request', 'Review the requested meetup details.', 'teal', 'listing', 6, NULL, 0, 1, '2026-11-12 02:10:00.000'),
  (2, 4, 'Jun Reyes sent a reserve request', 'Review the requested meetup details.', 'teal', 'listing', 3, NULL, 0, 1, '2026-11-12 01:15:00.000'),
  (3, 4, 'Reserve request declined', 'Mika Santos declined your Homemade Brownies (Box of 6) request.', 'amber', 'listing', 5, NULL, 1, 1, '2026-11-06 05:00:00.000'),
  (4, 4, 'Your reserve was accepted', 'Ana Dela Cruz accepted your Laboratory Gown (Small) request.', 'green', 'listing', 4, NULL, 1, 1, '2026-10-19 02:00:00.000'),
  (5, 4, 'Item marked as sold', 'Laboratory Gown (Small) was handed over by Ana Dela Cruz. You can now leave a review.', 'green', 'review', 4, NULL, 1, 1, '2026-10-20 07:00:00.000'),
  (6, 4, 'New review received', 'Ana Dela Cruz gave you 5 stars: “Friendly and easy to meet!”', 'blue', 'shop', 4, NULL, 1, 1, '2026-10-21 03:20:00.000');

-- reviews
INSERT INTO `reviews` (`id`, `listing_id`, `reservation_id`, `reviewer_id`, `reviewer_name`, `reviewee_id`, `reviewee_name`, `rating`, `tags`, `comment`, `is_sample`, `created_at`) VALUES
  (1, 4, 6, 3, 'Ana Dela Cruz', 4, 'Carlo Mendoza', 5, '["On time","Friendly"]', 'Friendly and easy to meet. Paid in cash right on time!', 1, '2026-10-21 03:15:00.000');

COMMIT;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- END OF SEED
-- ============================================================================
