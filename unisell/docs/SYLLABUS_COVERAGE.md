# Syllabus coverage — Weeks 4–17

This document is the evidence map for the course syllabus. Every week from 4
to 17 has at least one implementation that can be demonstrated in the running
UniSell project. The two headline patterns are:

- **Structural week → Bridge** (`backend/src/Patterns/Structural/Bridge.php`)
- **Behavioral week → Observer** (`backend/src/Patterns/Behavioral/Observer.php`)

The other patterns in those weeks are also used for real work, not just named in
comments. The backend is a working PHP 8 + MySQL API that the React Native app
can call; json-server remains the offline fallback.

---

## 1. What was added to the project

| Area | Files | What it does |
| --- | --- | --- |
| MySQL schema | `database.sql` | 10 tables, foreign keys, checks, indexes, 4 views, 6 fixed categories. Includes `remember_tokens` for Week 17. |
| Demo data | `database.seed.sql`, `scripts/build-db-seed.js` | 4 students, 18 listings, 6 reservations, 6 chats, 16 messages, 6 notifications, 1 review. Regenerates from `server/db.seed.json`. |
| One-file package | `unisell-full-database.sql`, `unisell-mysql-database.zip` | Import-ready schema + seed for MySQL Workbench or the CLI. |
| PHP backend | `backend/` | Router, controllers, repositories, middleware, patterns, admin page, tests, OpenAPI. |
| App integration | `src/api/apiClient.ts`, `src/api/authApi.ts`, `src/utils/storage.ts`, `src/context/AuthContext.tsx` | Sends `X-API-Key`, stores the Bearer token, tries PHP auth first, falls back to json-server. |
| Documentation | `backend/README.md`, `docs/DATABASE.md`, this file | Setup, API reference, pattern map, demo steps. |

---

## 2. Run it

### Option A — PHP + MySQL (full backend)

```powershell
# 1) Import the database (port 3360 on this PC; drop -P on a 3306 install)
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -P 3360 `
  --default-character-set=utf8mb4 -e "source database.sql"
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -P 3360 `
  --default-character-set=utf8mb4 unisell -e "source database.seed.sql"

# 2) Configure the backend
Copy-Item backend\.env.example backend\.env
# edit DB_PORT, DB_PASS, APP_SECRET

# 3) Start the API on port 3001
& "C:\xampp\php\php.exe" -S 0.0.0.0:3001 -t backend/public backend/public/index.php
```

Open <http://localhost:3001/health>, <http://localhost:3001/docs>, and
<http://localhost:3001/admin.php>.

For the app, set:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.20:3001
EXPO_PUBLIC_API_KEY=unisell-demo-key
```

### Option B — json-server (offline demo)

```powershell
npm run api
```

Do not run json-server and the PHP server on the same port at the same time.
The app tries PHP auth first and falls back to json-server when it gets a 404.

### Run the automated smoke test

```powershell
powershell -ExecutionPolicy Bypass -File backend\tests\smoke.ps1
```

It covers 20 checks: health, API-key rejection, two logins, create listing,
spoofed seller rejection, reserve, accept, listing becomes reserved, Observer
notification, sold, review, review notification, report, spoofed chat sender
rejection, notification no-op, and cleanup.

---

## 3. Pattern evidence map

### Structural patterns (Weeks 4–5)

| Pattern | File | Real use in UniSell |
| --- | --- | --- |
| **Bridge (chosen)** | `backend/src/Patterns/Structural/Bridge.php` | `ListingCatalog` (abstraction) delegates to `ListingSource` (implementor). MySQL uses `ListingRepository`; when MySQL is down the same catalog uses `JsonListingSource`. Controllers never know which storage is active. |
| Adapter | `backend/src/Patterns/Structural/Adapter.php` | `JsonListingAdapter` converts json-server camelCase records (`sellerId`, `meetupSpot`, `category`) into the snake_case row shape the backend already serializes. |
| Composite | `backend/src/Patterns/Structural/Composite.php` | `AllOfFilter` composes `EqualityFilter`, `CategoryFilter`, `PriceFilter`, and `SearchFilter` into one WHERE tree used by `ListingRepository`. |
| Decorator | `backend/src/Patterns/Structural/Decorator.php` | `LoggingListingSource` writes `storage/logs/api.log`; `CachedListingSource` caches repeated reads for one request. Both wrap any `ListingSource`. |
| Proxy | `backend/src/Patterns/Structural/Proxy.php` | `SecuredListingSourceProxy` lets reads through but checks ownership on create/update/delete. It is wired in `Container::listingsFor($user)` and used by `ListingController`. |

### Behavioral patterns (Weeks 6–7)

| Pattern | File | Real use in UniSell |
| --- | --- | --- |
| **Observer (chosen)** | `backend/src/Patterns/Behavioral/Observer.php` | `EventDispatcher` publishes `reservation.created`, `reservation.accepted`, `listing.sold`, `review.created`, `message.sent`, etc. `NotificationObserver` writes the notification row; `ActivityLogObserver` writes `storage/logs/events.log`. Controllers do not call notification code directly. |
| Strategy | `backend/src/Patterns/Behavioral/Strategy.php` | `AuthManager` chooses Bearer-token or session auth. `ListingSortFactory` chooses newest/oldest/price/title ordering for the repository. |
| Chain of Responsibility | `backend/src/Patterns/Behavioral/ChainOfResponsibility.php` | Every request passes `RateLimitHandler` → `ApiKeyHandler` → `AuthHandler` before the controller. A handler can stop the chain with 429/401. |
| State | `backend/src/Patterns/Behavioral/State.php` | `ReservationStateFactory` enforces `pending → accepted/declined/cancelled`, `accepted → completed/cancelled`, and rejects invalid moves with 409. |
| Memento | `backend/src/Patterns/Behavioral/Memento.php` | Before a seller accepts/declines, the controller saves the old reservation + listing status. `POST /reservations/{id}/undo` restores it for 10 minutes. The snapshot lives server-side, so the client cannot forge it. |
| Visitor | `backend/src/Patterns/Behavioral/Visitor.php` | `ListingReportVisitor` builds totals by category/status; `CsvListingVisitor` exports CSV. `GET /reports/listings?format=csv` uses it. |

---

## 4. Week-by-week coverage

### Week 4 — Structural design patterns I

**Implementation:** Bridge.

- `ListingCatalog` is the abstraction; `ListingSource` is the implementor.
- `ListingCatalogFactory::make()` picks MySQL or the JSON fallback at runtime.
- `ListingController` only calls `$container->listings`, so switching storage
  does not change a single controller.
- Demo: stop MySQL (or set `FALLBACK_TO_JSON=true`), request `GET /listings`,
  and the same JSON shape still comes back from `server/db.seed.json`.

### Week 5 — Structural design patterns II

**Implementation:** Adapter, Composite, Decorator, Proxy.

- Adapter: `JsonListingAdapter` maps the legacy JSON records.
- Composite: the filter tree in `ListingRepository::where()`.
- Decorator: logging and request caching wrap the source.
- Proxy: `SecuredListingSourceProxy` blocks non-owner writes.
- Demo: `GET /listings?category=Textbooks&minPrice=100&maxPrice=500&q=calculus`
  builds a Composite query; `backend/storage/logs/api.log` shows the
  Decorator; a second student trying to PATCH another seller's listing gets
  403 from the Proxy/ownership check.

### Week 6 — Behavioral design patterns I

**Implementation:** Observer.

- `EventDispatcher` is the subject; `NotificationObserver` and
  `ActivityLogObserver` are observers.
- `ReservationController::accept()` dispatches `reservation.accepted`; the
  buyer gets a notification without the controller knowing how notifications
  are stored.
- Demo: reserve as Jun, accept as Mika, then `GET /notifications?userId=2`
  returns "Your reserve was accepted". `storage/logs/events.log` has the audit
  line.

### Week 7 — Behavioral design patterns II

**Implementation:** Strategy, Chain of Responsibility, State, Memento, Visitor.

- Strategy: `AuthManager` and `ListingSortFactory`.
- Chain: rate limit → API key → auth.
- State: reservation transitions.
- Memento: `POST /reservations/{id}/undo`.
- Visitor: `GET /reports/listings` and `?format=csv`.
- Demo: accept a reservation, then undo it; the reservation returns to
  `pending` and the listing returns to `available`. Then call the report
  endpoint and see the Visitor summary.

### Week 8 — PHP fundamentals and request lifecycle

**Implementation:** `backend/bootstrap.php`, `backend/public/index.php`,
`backend/src/Core/Router.php`, `Request.php`, `Response.php`, controllers.

- Front controller pattern: one `index.php` boots config, session, CORS,
  autoloading, and dispatch.
- `Router` matches method + path and supports the `/api` alias.
- `Request` reads JSON bodies, query strings, headers, IP, and the current
  user; `Response` centralizes JSON/text/204/error output.
- Demo: `GET /health` and `GET /api/health` return the same JSON.

### Week 9 — MySQL schema, SQL, and relationships

**Implementation:** `database.sql`, `database.seed.sql`,
`backend/src/Repositories/*`.

- 10 tables with foreign keys, `CHECK` constraints, unique keys, indexes, and
  4 views.
- Repositories use PDO prepared statements for every query.
- Denormalized snapshots (`seller_name`, `listing_title`, `buyer_course`) keep
  old rows readable after a profile edit.
- Demo: import the schema/seed, run `SELECT * FROM v_seller_stats;`, then use
  the app/API to create a listing and see it in MySQL.

### Week 10 — REST API design and JSON contracts

**Implementation:** `backend/src/Controllers/*`, `backend/src/Core/Serializer.php`,
`backend/openapi.yaml`.

- Camel-case JSON matches the existing app types (`sellerId`, `meetupSpot`,
  `soldAt`, `createdAt`).
- Status codes: 200/201/204, 400/401/403/404/409/422/429.
- Pagination headers (`X-Total-Count`), filters, sorting.
- OpenAPI 3 document at `GET /docs`; Postman collection in
  `backend/postman/`.
- Demo: open `/docs`, then run the Postman folders in order.

### Week 11 — Authentication, authorization, secure coding

**Implementation:** `Token.php`, `AuthController.php`, `Ownership.php`,
`Validator.php`, `ChainOfResponsibility.php`.

- `X-API-Key` gate.
- HMAC-SHA256 Bearer token with `sub`, `iat`, `exp`, `jti`.
- Session auth for the admin page.
- `password_hash(..., PASSWORD_DEFAULT)` for new accounts; the seed's SHA-256
  hashes are accepted for demo compatibility.
- Ownership checks in controllers and the Proxy; a spoofed `sellerId`,
  `buyerId`, or `senderId` is ignored or rejected.
- Input validation and CORS headers.
- Demo: `POST /listings` without a token → 401; with a token → 201. A second
  student's token on the first student's listing → 403.

### Week 12 — Testing, debugging, and documentation

**Implementation:** `backend/tests/smoke.ps1`,
`backend/postman/UniSell-API.postman_collection.json`, `GET /health`,
`GET /docs`, `storage/logs/`.

- Smoke test runs 20 assertions and exits non-zero on failure.
- Postman collection has login scripts that store tokens automatically.
- PHP lint was run over every backend file; TypeScript typecheck passes.
- Logs: `storage/logs/api.log` (Decorator), `events.log` (Observer),
  `storage/rate/` (rate limiter), `storage/mementos/` (Memento).
- Demo: run the smoke test and show the 20 PASS lines.

### Week 13 — PHP forms and server-rendered UI

**Implementation:** `backend/public/admin.php`.

- Server-rendered HTML form with create/update/delete/mark-sold actions.
- Uses functions, `if`/`else`, `foreach`, `match`, and a small layout.
- Validation errors and success messages use a flash message + redirect
  (Post/Redirect/Get).
- MySQL CRUD through the same `Container` and repositories as the JSON API.
- Demo: log in at `/admin.php`, create a listing, edit it, mark it sold, delete
  it.

### Week 14 — Sessions, cookies, and CSRF

**Implementation:** `backend/bootstrap.php`, `Csrf.php`, `admin.php`,
`RememberMe.php`.

- PHP session starts in `bootstrap.php` with `HttpOnly`, `SameSite=Lax`, and
  optional `Secure`.
- Admin login regenerates the session id.
- Every admin POST includes a CSRF token; `Csrf::validate()` uses
  `hash_equals`.
- Logout destroys the session and clears the session cookie.
- Demo: inspect the `Set-Cookie` headers; submit an admin form without the
  CSRF field and see it rejected.

### Week 15 — CRUD operations and business workflows

**Implementation:** listing, reservation, chat, notification, and review
controllers/repositories.

- Create/read/update/delete for listings.
- Reserve → accept/decline/cancel → sold → review flow.
- Chat threads and messages, with read receipts.
- Notifications are generated by the Observer.
- Demo: run the full smoke test or follow the demo script below.

### Week 16 — Advanced data operations and ownership

**Implementation:** `ReservationController.php`, `ChatController.php`,
`ReviewController.php`, `Ownership.php`.

- Join queries and snapshots keep old chats/reviews correct.
- Participants-only access to reservations and chats.
- Review eligibility: completed sale, participant, not self, not duplicate.
- State machine prevents invalid transitions.
- Observer notifications for accept/decline/cancel/sold/review/message.
- Demo: try to review before the sale is sold → 409; after sold → 201; review
  again → 409.

### Week 17 — Persistent login and deployment

**Implementation:** `remember_tokens` table, `RememberMe.php`,
`SessionAuthStrategy`, `backend/.env.example`, `backend/README.md`,
`backend/public/.htaccess` (if present) or the built-in server command.

- Selector + validator cookie: the database stores the selector and a SHA-256
  hash of the validator; the cookie is `selector:validator`.
- Cookie is `HttpOnly`, `SameSite=Lax`, optional `Secure`, and expires after
  `REMEMBER_DAYS`.
- On a new request, `SessionAuthStrategy` restores the session from the cookie
  if the PHP session expired.
- Logout deletes the token row and clears the cookie.
- Demo: log in with "Keep me signed in" on `/admin.php`, close the browser,
  reopen `/admin.php`, and the session is restored. Log out and the token row
  is gone.

---

## 5. End-to-end demo script

1. Import `unisell-full-database.sql` in MySQL Workbench. Show `users`,
   `listings`, `reservations`, and the 4 views.
2. Start the PHP server and open `/health`.
3. Open `/docs` to show the OpenAPI contract.
4. Log in as Mika in the app (or Postman) and create a listing.
5. Log in as Jun and reserve the listing with a meetup spot/time.
6. As Mika, accept the request. Show:
   - listing status becomes `reserved`;
   - Jun's notifications contain "Your reserve was accepted";
   - `events.log` has the Observer line.
7. As Mika, mark the listing sold.
8. As Jun, leave a 5-star review with tags.
9. Show Mika's notification for the new review.
10. Open `GET /reports/listings` (JSON) and `?format=csv` (CSV).
11. Accept another request and use `POST /reservations/{id}/undo` to show the
    Memento restoring the previous state.
12. Open `/admin.php`, sign in, create/edit/delete a listing, and show the
    CSRF token + session cookie.
13. Run `backend/tests/smoke.ps1` and show 20/20 PASS.
14. Stop MySQL and request `GET /listings` again to show the Bridge/Adapter
    JSON fallback (read-only).

---

## 6. Verification performed

| Check | Result |
| --- | --- |
| PHP syntax lint over all backend files | 47 files, 0 failures |
| MySQL 8 import of `database.sql` + `database.seed.sql` | Success |
| MySQL 8 import of `unisell-full-database.sql` | Success; 4 users, 18 listings, 6 reservations, 6 chats, 16 messages, 6 notifications, 1 review, 0 remember tokens, 4 views |
| `backend/tests/smoke.ps1` | 20 passed, 0 failed |
| Admin login + create listing | Success (session + CSRF) |
| TypeScript `npm run typecheck` | Pass |

The live MySQL root password on the original machine was unknown, so the
backend was validated against a temporary MySQL 8 instance on port 3399. The
same schema/seed is what ships in the ZIP and the combined SQL file.

---

## 7. Security notes and honest limitations

- Demo seed passwords are SHA-256 for import speed; new accounts use
  `PASSWORD_DEFAULT` (bcrypt on this PHP build). Production should migrate the
  demo hashes to bcrypt/Argon2.
- The HMAC token is stateless; logout clears the local token and session, but a
  stolen unexpired token remains valid until `exp`. A production build should
  add a token revocation table or short-lived access + refresh tokens.
- Remember-me tokens are not rotated on every use yet.
- The rate limiter is file-based and suitable for one demo machine.
- The JSON fallback is read-only.
- The admin page is a teaching/demo surface; a production deployment would add
  an `is_admin` role and HTTPS.
