# UniSell — MySQL Database

The app ships with `json-server` for the offline hackathon demo. This folder
also has a full **MySQL 8** design for the same data model. The PHP backend in
[`../backend/`](../backend/) uses this schema, so the database is not just a
document: the API, admin page, and smoke test all run against it.

## Files

| File | What it does |
| --- | --- |
| [`../database.sql`](../database.sql) | Creates the `unisell` database, 10 tables, constraints, indexes, and 4 views. Also inserts the 6 fixed categories. |
| [`../database.seed.sql`](../database.seed.sql) | Demo rows generated from `server/db.seed.json` (4 students, 18 listings, 6 reservations, 6 chats, 16 messages, 6 notifications, 1 review). |
| [`../scripts/build-db-seed.js`](../scripts/build-db-seed.js) | Regenerates `database.seed.sql` from a json-server snapshot and checks foreign keys first. |

## Import

The local MySQL on this machine listens on **port 3360** (see
`C:\ProgramData\MySQL\MySQL Server 8.0\my.ini`). Use `-P 3360`; on a standard
install drop the flag. Run the commands from the `unisell/` project folder so
`source database.sql` can find the file.

```powershell
# 1) schema (safe to re-run; it drops and recreates the tables)
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -P 3360 `
  --default-character-set=utf8mb4 -e "source database.sql"

# 2) demo data (safe to re-run; it clears the data tables first)
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -P 3360 `
  --default-character-set=utf8mb4 unisell -e "source database.seed.sql"
```

If `mysql` is on your PATH, shorten the command to
`mysql -u root -p -P 3360 -e "source database.sql"`. On a standard MySQL
install (port 3306) drop `-P 3360`.

Quick check:

```sql
USE unisell;
SELECT COUNT(*) AS students FROM users;          -- 4
SELECT COUNT(*) AS listings FROM listings;       -- 18
SELECT * FROM v_seller_stats ORDER BY average_rating DESC;
```

Every seeded student has the demo password `unisell123`. The seed stores a
SHA-256 hash for sample data only — a real backend should use `bcrypt` or
Argon2.

## Regenerate the seed after a demo session

```powershell
npm run db:seed:sql
```

By default it reads `server/db.seed.json` (the clean baseline). You can also
point it at a live snapshot:

```powershell
node scripts/build-db-seed.js server/db.json
```

The generator refuses to write the file if a listing, reservation, chat,
message, notification, or review points at an id that does not exist.

## Tables

```
users 1─────* listings 1─────* favorites
  │              │ 1
  │              ├──────* reservations 1───* reviews
  │              ├──────* chats 1─────────* chat_messages
  │              └──────* notifications
  └──────────────────────* reviews (reviewer / reviewee)
```

| Table | Purpose | Notes |
| --- | --- | --- |
| `users` | Student accounts | `student_id` is unique; `photo` is a base64 data URI; passwords are hashed. |
| `remember_tokens` | Persistent login | Week 17 selector + validator-hash cookie. Empty in the seed; created on a "remember me" login. |
| `categories` | Filter chips | Six fixed rows: Textbooks, Uniforms, Gadgets, Dorm Items, Food, Others. |
| `listings` | Items for sale | `seller_*` columns are snapshots, like the app's `Listing` type. `condition` is a reserved word, so it is always backticked. |
| `favorites` | Saved listings | Unique on `(user_id, listing_id)`. |
| `reservations` | Meet-and-buy requests | Status: pending, accepted, declined, cancelled, completed. |
| `chats` | One thread per listing + buyer | Unique on `(listing_id, buyer_id)`. Listing fields are snapshots. |
| `chat_messages` | Messages in a thread | `is_read` means the recipient opened the chat. |
| `notifications` | Per-student updates | `target` plus optional `listing_id` / `reservation_id` drives navigation. |
| `reviews` | Ratings after a sale | Both parties may review; unique on `(reservation_id, reviewer_id)`; 1–5 check. |

## Views

| View | Returns |
| --- | --- |
| `v_listings` | Listings joined with category name and favorite count — matches the app's `Listing` payload shape. |
| `v_seller_stats` | Per-student listing count, sold count, completed sales, average rating, review count. |
| `v_reservation_details` | Reservation snapshots plus the live listing price, status, and category. |
| `v_chat_threads` | Inbox rows with last message, last message time, and unread counts for the buyer and the seller. |

## Design choices

- **Denormalized snapshots** (`seller_name`, `listing_title`, `buyer_course`,
  …) mirror the app types so an old request or chat still renders after a
  profile or listing edit.
- **Photos are `LONGTEXT`** because sellers can upload compressed
  `data:image/jpeg;base64,...` URIs; JSON arrays use the native `JSON` type.
- **`ON DELETE CASCADE`** for rows that only make sense with their parent
  (a message without a chat, a favorite without a listing). Notifications use
  `SET NULL` so the text survives after a listing is removed.
- **No triggers.** Reservation acceptance and listing status changes stay in
  the backend so the API can check ownership, update the listing, and notify
  the other party in one request.
- **MySQL 8** features used: `CHECK` constraints, `JSON`, `FULLTEXT` on
  InnoDB, and `CURRENT_TIMESTAMP(3)` for millisecond timestamps matching the
  app's ISO dates.
