-- ============================================================================
-- UniSell DOrSU — Non-Destructive MySQL 8 Migration for Google Sign-In & RBAC
-- ============================================================================
-- Safe to run on an existing `unisell` MySQL database WITHOUT deleting any
-- student accounts, listings, chats, reservations, notifications, or reviews.
--
-- Usage:
--   mysql -u root -p -P 3360 --default-character-set=utf8mb4 unisell < database.google-auth-migration.sql
-- ============================================================================

USE `unisell`;

DROP PROCEDURE IF EXISTS `sp_unisell_migrate_google_auth`;

DELIMITER $$

CREATE PROCEDURE `sp_unisell_migrate_google_auth`()
BEGIN
  -- 1. Allow NULL password_hash for passwordless Google Sign-In accounts
  ALTER TABLE `users`
    MODIFY COLUMN `password_hash` VARCHAR(255) DEFAULT NULL
    COMMENT 'NULL for Google-only accounts';

  -- 2. Add Google OAuth subject identifier
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'google_sub'
  ) THEN
    ALTER TABLE `users`
      ADD COLUMN `google_sub` VARCHAR(255) DEFAULT NULL
      COMMENT 'Verified Google OAuth subject ID' AFTER `password_hash`;
  END IF;

  -- 3. Add authentication provider flag
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'auth_provider'
  ) THEN
    ALTER TABLE `users`
      ADD COLUMN `auth_provider` ENUM('local','google') NOT NULL DEFAULT 'local'
      AFTER `google_sub`;
  END IF;

  -- 4. Add email_verified claim flag
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'email_verified'
  ) THEN
    ALTER TABLE `users`
      ADD COLUMN `email_verified` TINYINT(1) NOT NULL DEFAULT 0
      COMMENT 'Verified email claim' AFTER `auth_provider`;
  END IF;

  -- 5. Add explicit RBAC role column (defaulting existing users to student)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
  ) THEN
    ALTER TABLE `users`
      ADD COLUMN `role` ENUM('student','admin') NOT NULL DEFAULT 'student'
      AFTER `email_verified`;
  END IF;

  -- 6. Add account active status flag
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_active'
  ) THEN
    ALTER TABLE `users`
      ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1
      AFTER `role`;
  END IF;

  -- 7. Prevent duplicate Google account links
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'uk_users_google_sub'
  ) THEN
    ALTER TABLE `users`
      ADD UNIQUE KEY `uk_users_google_sub` (`google_sub`);
  END IF;

  -- 8. Index role lookups
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_role'
  ) THEN
    ALTER TABLE `users`
      ADD KEY `idx_users_role` (`role`);
  END IF;
END$$

DELIMITER ;

CALL `sp_unisell_migrate_google_auth`();
DROP PROCEDURE IF EXISTS `sp_unisell_migrate_google_auth`;

CREATE TABLE IF NOT EXISTS `admin_allowlist` (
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

INSERT IGNORE INTO `admin_allowlist` (`email`, `note`, `is_active`) VALUES
  ('kreencroon@gmail.com', 'Primary UniSell administrator', 1);
