# UniSell PHP + MySQL backend

This folder is the server-side half of UniSell. It uses the same MySQL schema
as `../database.sql` and mirrors the camelCase JSON shape used by the React
Native app, so screens can switch between the PHP API and json-server without
being rewritten.

## 1. Create the database

```powershell
# from the unisell/ project folder
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -P 3360 `
  --default-character-set=utf8mb4 -e "source database.sql"

& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -P 3360 `
  --default-character-set=utf8mb4 unisell -e "source database.seed.sql"
```

Or import the one-file package at the repository root:
`unisell-full-database.sql` (also available as
`unisell-mysql-database.zip`). Drop `-P 3360` on a standard port-3306 install.

## 2. Configure the backend

```powershell
Copy-Item backend\.env.example backend\.env
```

Edit `backend/.env`:

- `DB_PORT=3360` on this machine (use `3306` on a standard install)
- `DB_PASS=your MySQL root password`
- `APP_SECRET=` a long random string
- `API_KEY=unisell-demo-key` (must match the app's `EXPO_PUBLIC_API_KEY`)
- `REQUIRE_AUTH=false` keeps reads public; write routes still require a Bearer
  token from `/auth/login`.

`backend/.env` is git-ignored. Never commit it.

## 3. Run

```powershell
& "C:\xampp\php\php.exe" -S 0.0.0.0:3001 -t backend/public backend/public/index.php
```

Then open:

- API health: <http://localhost:3001/health>
- OpenAPI YAML: <http://localhost:3001/docs>
- Admin page: <http://localhost:3001/admin.php>
  (demo: `mika.santos@dorsu.edu.ph` / `unisell123`)

Every API route works with and without the `/api` prefix, e.g.
`/listings` and `/api/listings`.

## 4. Run the smoke test

```powershell
powershell -ExecutionPolicy Bypass -File backend\tests\smoke.ps1
```

The script creates a listing, reserves it as a second student, accepts it,
checks the Observer notification, marks it sold, reviews it, checks the report,
and deletes the test row. It expects the seeded demo accounts.

Postman users can import
[`postman/UniSell-API.postman_collection.json`](postman/UniSell-API.postman_collection.json)
and run the folders in order.

## 5. Switch the app to PHP

In the project root `.env` (or shell):

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.20:3001
EXPO_PUBLIC_API_KEY=unisell-demo-key
```

Use the laptop's LAN IP for a physical phone. Leave `EXPO_PUBLIC_API_KEY` unset
when using json-server so the offline demo stays a simple CORS request.

The app tries the PHP endpoints first (`/auth/login`, `/auth/signup`,
`/auth/password`). If they return 404, it falls back to the json-server
`/users` flow; a real 401/422 is shown to the student instead of being hidden.

## 6. Design patterns in this folder

| Pattern | Where | Why it is real |
| --- | --- | --- |
| **Bridge** (chosen) | `src/Patterns/Structural/Bridge.php` | `ListingCatalog` talks to a `ListingSource` implementor: MySQL or the JSON fallback. |
| Adapter | `src/Patterns/Structural/Adapter.php` | Converts json-server camelCase records into the MySQL row shape. |
| Composite | `src/Patterns/Structural/Composite.php` | Builds the listing WHERE clause as a tree of filters. |
| Decorator | `src/Patterns/Structural/Decorator.php` | Request cache + `storage/logs/api.log` around the source. |
| Proxy | `src/Patterns/Structural/Proxy.php` | Protection proxy: create/update/delete check the signed-in owner. |
| **Observer** (chosen) | `src/Patterns/Behavioral/Observer.php` | Domain events write notifications and the audit log. |
| Strategy | `src/Patterns/Behavioral/Strategy.php` | Bearer/session auth and listing sort order. |
| Chain of Responsibility | `src/Patterns/Behavioral/ChainOfResponsibility.php` | Rate limit -> API key -> authentication. |
| State | `src/Patterns/Behavioral/State.php` | Valid reservation transitions (`pending` -> `accepted` ...). |
| Memento | `src/Patterns/Behavioral/Memento.php` | Server-side snapshot for `POST /reservations/{id}/undo`. |
| Visitor | `src/Patterns/Behavioral/Visitor.php` | JSON/CSV listing reports without changing the catalog. |

## 7. Security notes

- Passwords from the SQL seed are SHA-256 only so the sample accounts import
  quickly; new accounts use `password_hash(..., PASSWORD_DEFAULT)` (bcrypt on
  this PHP build). Production should migrate the demo hashes.
- The Bearer token is HMAC-SHA256 signed with `APP_SECRET` and expires after
  `TOKEN_TTL`.
- The admin page uses a PHP session, a CSRF token, and HttpOnly/SameSite
  cookies. "Remember me" uses the selector + validator-hash pattern in
  `remember_tokens`.
- Write routes enforce ownership in both the controller (`Ownership`) and the
  protection proxy. A client cannot spoof `sellerId` or `senderId`.
- `X-API-Key` is checked by a Chain of Responsibility handler before auth.

## 8. Limitations

- The JSON fallback is read-only; writes return 503 when MySQL is down.
- No email verification or password-reset mail is sent; the demo marks seeded
  students verified.
- The rate limiter is file-based, suitable for one demo machine, not a
  multi-server deployment.
- Remember-me tokens are not rotated on every use yet; rotate them in a
  production build.
