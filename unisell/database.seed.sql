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
DELETE FROM `admin_allowlist`;
ALTER TABLE `admin_allowlist` AUTO_INCREMENT = 1;
DELETE FROM `users`;
ALTER TABLE `users` AUTO_INCREMENT = 1;

-- authorized Google Sign-In administrators (no password stored; verified via Google OAuth)
INSERT INTO `admin_allowlist` (`email`, `note`, `is_active`) VALUES
  ('kreencroon@gmail.com', 'Primary UniSell administrator', 1);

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
