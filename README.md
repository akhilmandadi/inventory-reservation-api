# Inventory Reservation API

A small Node.js and TypeScript backend that reserves inventory for a SKU using PostgreSQL. It is designed to demonstrate layered backend architecture, safe database transactions, and reliable behavior when requests arrive concurrently.

## 1. Project Overview

The API accepts a SKU and quantity, checks available stock, decreases inventory, and records a reservation. The inventory update and reservation insert happen in one database transaction, so a failed insert does not leave stock incorrectly reduced.

Main capabilities:

- `GET /health` checks that PostgreSQL can answer a query.
- `POST /reservations` validates and creates a reservation.
- Conditional SQL updates prevent concurrent requests from reserving more stock than is available.
- Unit/API tests use Fastify's built-in `app.inject()`; integration tests use a dedicated PostgreSQL database.

| Technology | Why it is used |
| --- | --- |
| Node.js | Runs the server-side JavaScript application. |
| TypeScript | Adds static types and catches many mistakes before runtime. |
| Fastify | Provides HTTP routing and request handling. |
| PostgreSQL | Stores inventory and reservation records with relational constraints. |
| `pg` | Connects to PostgreSQL and runs parameterized SQL directly. |
| Zod | Validates reservation request bodies at the API boundary. |
| Vitest | Runs the HTTP and PostgreSQL integration test suites. |

## 2. Architecture

The application separates HTTP handling, business rules, and SQL access:

```mermaid
flowchart LR
    Client --> Routes
    Routes -->|validated input and HTTP response mapping| Services
    Services -->|transaction and business decisions| Repositories
    Repositories -->|parameterized SQL| PostgreSQL
    PostgreSQL --> Repositories
    Repositories --> Services
    Services --> Routes
    Routes --> Client
```

- **Routes** (`src/routes/`) validate HTTP input and map service outcomes to status codes and response bodies. They do not contain SQL.
- **Services** (`src/services/`) implement reservation business logic and own the transaction.
- **Repositories** (`src/repositories/`) execute SQL and translate database rows into application types.
- **Database setup** (`src/db.ts`) creates a shared PostgreSQL connection pool.
- **App and server setup** (`src/app.ts`, `src/server.ts`) keep route registration separate from opening a network listener. This also lets tests use `app.inject()`.

Request flow for a reservation:

1. Fastify receives `POST /reservations`.
2. Zod checks that `sku` is nonblank and `quantity` is a positive PostgreSQL `INTEGER`.
3. The route calls `createReservation()`.
4. The service starts a transaction, asks the inventory repository to decrement stock, and asks the reservation repository to insert the reservation.
5. The service commits on success or rolls back on failure, then releases the database client.
6. The route maps the result to `201`, `404`, or `409`.

The health endpoint is separate from this flow: it runs `SELECT 1` directly through the pool and returns `503` if PostgreSQL is unavailable.

## 3. Project Structure

```text
.
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
├── src/
│   ├── app.ts
│   ├── db.ts
│   ├── server.ts
│   ├── db/
│   │   └── migrations/
│   │       └── 001_initial_schema.sql
│   ├── repositories/
│   │   ├── inventory-repository.ts
│   │   └── reservation-repository.ts
│   ├── routes/
│   │   └── reservations.ts
│   └── services/
│       └── reservation-service.ts
├── tests/
│   ├── reservations.test.ts
│   └── reservations.integration.test.ts
├── tsconfig.json
└── tsconfig.test.json
```

- `src/app.ts`: constructs Fastify and registers routes; does not listen on a port.
- `src/server.ts`: starts the app on `127.0.0.1:3000`.
- `src/db.ts`: configures the `pg` connection pool.
- `src/routes/`: HTTP validation and response mapping.
- `src/services/`: reservation transaction and business outcomes.
- `src/repositories/`: database queries and row mapping.
- `src/db/migrations/`: SQL schema migrations.
- `tests/reservations.test.ts`: HTTP tests with a mocked reservation service.
- `tests/reservations.integration.test.ts`: tests the real app and PostgreSQL.
- `tsconfig.json`: strict TypeScript configuration for production source.
- `tsconfig.test.json`: includes source and tests for type-checking, without emitting files.

There is no Vitest config file; test behavior and the integration command are defined by the npm scripts and test files.

## 4. Prerequisites

- **Node.js 20 or newer** and npm. Fastify 5 is used; the project does not pin an exact Node.js version.
- **PostgreSQL 13 or newer** is recommended. The schema uses `gen_random_uuid()` for reservation IDs.
- **Git** to clone the repository.
- **Homebrew** for the PostgreSQL installation steps below, unless PostgreSQL is already installed another way.

Check what is installed:

```sh
node --version
npm --version
git --version
psql --version
brew --version
```

`psql` and `createdb` are PostgreSQL command-line tools. They are installed with the Homebrew PostgreSQL formula.

## 5. Local Setup Instructions

### Clone the repository and install Node dependencies

Replace `<repository-url>` with the clone URL for this repository:

```sh
git clone <repository-url>
cd quince-interview
npm ci
```

The repository does not declare a GitHub URL in `package.json`, so the clone URL must come from the repository owner or GitHub page.

### Install and start PostgreSQL with Homebrew

The project connects to PostgreSQL on **this Mac**, at `localhost:5432` by default. PostgreSQL runs as a local background service; it is not started by the Node.js app. With Homebrew's PostgreSQL 17 formula:

```sh
brew install postgresql@17
brew services start postgresql@17
brew services list | grep postgresql
pg_isready -h localhost -p 5432
```

`pg_isready` should report that the server is accepting connections. Homebrew manages the database files and service. The application connects to `localhost:5432`; to see the exact data-directory path on your Mac, connect with `psql` and run `SHOW data_directory;` (the path differs between machines).

Connect to the local server and check the connection:

```sh
psql -h localhost -p 5432 -U "$USER" -d postgres
```

At the `psql` prompt, run `SELECT current_database();` and `SHOW data_directory;`, then leave with `\q`. A typical Homebrew setup has a PostgreSQL role matching your macOS username. If yours uses a different role, use that role with `-U` and set `PGUSER` below.

**Already using Postgres.app?** Start its local server and ensure it listens on the host and port configured below. The same `psql` and `createdb` commands work when its command-line tools are on your `PATH`. This repository has no Docker or Compose setup.

### Create the development and test databases

Create each database once. If it already exists, skip its `createdb` command.

```sh
createdb -h localhost -p 5432 -U "$USER" quince_interview
createdb -h localhost -p 5432 -U "$USER" quince_interview_test
```

The application defaults to `quince_interview`. Integration tests explicitly use `quince_interview_test` to avoid changing development data.

### Configure environment variables

Create a local `.env` from the safe template:

```sh
cp .env.example .env
```

This project does **not** load `.env` automatically; it reads `process.env` and does not include a dotenv dependency. To load the file in the current terminal session:

```sh
set -a
source .env
set +a
```

The `.env` file is ignored by Git. Edit it locally if your PostgreSQL connection differs. The template contains no real credentials.

| Variable | Purpose | Default in the application |
| --- | --- | --- |
| `PGHOST` | PostgreSQL server host | `localhost` |
| `PGPORT` | PostgreSQL server port | `5432` |
| `PGDATABASE` | Database used by the app | `quince_interview` |
| `PGUSER` | PostgreSQL role | `process.env.USER` (usually your macOS username) |
| `PGPASSWORD` | Password for the role, if required | Unset; no password is hardcoded |

If password authentication is enabled locally, add `PGPASSWORD` to your ignored `.env` file. Do not commit the real `.env` file.

### Apply the database migration

Run the existing migration against **both** databases, using the corresponding database name:

```sh
psql -v ON_ERROR_STOP=1 -h localhost -p 5432 -U "$USER" \
  -d quince_interview \
  -f src/db/migrations/001_initial_schema.sql

psql -v ON_ERROR_STOP=1 -h localhost -p 5432 -U "$USER" \
  -d quince_interview_test \
  -f src/db/migrations/001_initial_schema.sql
```

If your role or port differs, use the matching `-U` or `-p` value. Verify each connection with `psql ... -d <database> -c "SELECT current_database();"` before applying schema changes.

### Start the application

```sh
npm run dev
```

The server listens at `http://127.0.0.1:3000`. To check the database-backed health endpoint, open another terminal and run:

```sh
curl -i http://127.0.0.1:3000/health
```

## 6. Database Setup and Migrations

The schema is in `src/db/migrations/001_initial_schema.sql`.

| Table | Important fields and rules |
| --- | --- |
| `inventory` | `sku` is the primary key. `available_quantity` is a required integer with a check that prevents negative stock. `updated_at` defaults to the current time. |
| `reservations` | `id` is a generated UUID primary key. `sku` is a foreign key to `inventory`. `quantity` must be positive. `status` defaults to `CONFIRMED` and is limited to `CONFIRMED` or `CANCELLED`. `created_at` defaults to the current time. |

The `reservations_sku_idx` index helps look up reservations by SKU. The foreign key prevents reservations for unknown inventory SKUs; check constraints protect data even if a write bypasses the API.

There is **no migration runner, migration npm script, or migration-history table**. Apply SQL files manually with `psql`, as shown above. The initial migration is not written to be re-applied to a database where its tables already exist.

For a future change, add a new ordered file such as `src/db/migrations/002_add_example.sql`. Apply it once to the development database and separately to the test database. Keep both schemas aligned; this project does not track which migrations have run.

## 7. Running the Application

These are the scripts defined in `package.json`:

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs `src/server.ts` with `tsx` and watches for changes. |
| `npm run build` | Compiles production TypeScript into `dist/`. |
| `npm start` | Runs the compiled `dist/server.js`; run `npm run build` first. |
| `npm run typecheck` | Type-checks both `src/**/*.ts` and `tests/**/*.ts` without emitting files. |
| `npx tsc --noEmit` | Type-checks production source using `tsconfig.json`. |
| `npm test` | Runs Vitest; integration tests are skipped unless explicitly enabled. |
| `npm run test:watch` | Runs Vitest in watch mode. |
| `npm run test:integration` | Runs the PostgreSQL integration test file with `PGDATABASE=quince_interview_test`. |

There is no npm migration command. Use the `psql` commands in [Database Setup and Migrations](#6-database-setup-and-migrations).

Local URLs:

- Health: `http://127.0.0.1:3000/health`
- Create reservation: `POST http://127.0.0.1:3000/reservations`

## 8. API Documentation

### `GET /health`

Checks PostgreSQL with `SELECT 1`.

**Success — HTTP 200**

```json
{ "status": "healthy", "database": "connected" }
```

**Database unavailable — HTTP 503**

```json
{
  "status": "unhealthy",
  "database": "disconnected",
  "error": "Database unavailable"
}
```

```sh
curl -i http://127.0.0.1:3000/health
```

### `POST /reservations`

Creates a reservation if the SKU exists and has enough stock. The JSON body requires:

| Field | Rules |
| --- | --- |
| `sku` | String that is not empty or whitespace-only. |
| `quantity` | Positive integer no greater than `2,147,483,647`. |

Example request (first seed `SKU-001` in the development database as described below):

```sh
curl -i -X POST http://127.0.0.1:3000/reservations \
  -H 'content-type: application/json' \
  -d '{"sku":"SKU-001","quantity":2}'
```

Before the first request, add inventory to the **development** database:

```sh
psql -h localhost -p 5432 -U "$USER" -d quince_interview \
  -c "INSERT INTO inventory (sku, available_quantity) VALUES ('SKU-001', 10);"
```

**Created — HTTP 201**

```json
{
  "status": "created",
  "reservation": {
    "id": "c6e8dfb0-3f26-4d60-87c9-35cd76d27127",
    "sku": "SKU-001",
    "quantity": 2,
    "status": "CONFIRMED",
    "createdAt": "2026-12-03T16:00:00.000Z"
  }
}
```

The ID and timestamp are generated by PostgreSQL; the timestamp in a JSON response is serialized as an ISO string.

**Invalid body — HTTP 400**

Empty or whitespace-only SKU, missing fields, non-integer or non-positive quantities, and quantities above the PostgreSQL integer limit return:

The exact issue objects vary depending on which field failed validation.

```json
{
  "status": "invalid_request",
  "error": "Invalid request body",
  "details": [
    {
      "code": "custom",
      "path": ["sku"],
      "message": "SKU must not be blank"
    }
  ]
}
```

`details` contains Zod's validation issues. Malformed JSON is rejected by Fastify with its own HTTP 400 error response before the route handler runs.

**SKU not found — HTTP 404**

```json
{ "status": "not_found", "error": "Inventory SKU not found" }
```

**Not enough stock — HTTP 409**

```json
{
  "status": "insufficient",
  "error": "Insufficient inventory",
  "availableQuantity": 1
}
```

Unexpected database or server errors are not converted into business responses by this route; they propagate to Fastify's error handling.

## 9. Testing

Run the HTTP/API tests:

```sh
npm test
```

`tests/reservations.test.ts` uses `app.inject()` and mocks `createReservation()`. It checks response mapping and request validation without connecting to PostgreSQL. The integration test file is skipped by default, so `npm test` is safe to run without a test database.

Run the real PostgreSQL integration tests:

```sh
npm run test:integration
```

The script sets `RUN_POSTGRES_INTEGRATION_TESTS=1` and `PGDATABASE=quince_interview_test`. The tests verify `current_database()` before writes, generate unique SKUs, clean up only their own rows, and close the app and pool. Never point them at the development database.

The integration scenarios verify:

1. A successful reservation and persisted inventory decrement.
2. A missing SKU returns `404` and creates no reservation.
3. Insufficient stock returns `409` and leaves data unchanged.
4. A temporary check constraint forces insertion to fail after the decrement, verifying that the transaction restores inventory.
5. Simultaneous requests cannot reserve more than the seeded stock.

The rollback test temporarily changes the test database's `reservations` table. Do not run multiple integration-test processes against the same test database at the same time.

To type-check both application and tests:

```sh
npm run typecheck
```

## 10. Important Engineering Concepts

- **Concurrent reservations:** PostgreSQL serializes conflicting row updates. The inventory query only decrements when `available_quantity >= quantity`, so simultaneous requests cannot drive stock below zero.
- **Atomic update:** The stock check and subtraction happen in one `UPDATE` statement, rather than a separate read followed by a write that could become stale.
- **Transaction and rollback:** The stock decrement and reservation insert use the same transaction. If insertion fails, rollback undoes the decrement too.
- **Connection pooling:** `pg.Pool` reuses database connections. The service checks out one client for its transaction and releases it on every path.
- **Input validation:** Zod rejects invalid request shapes before the service is called. The database constraints provide a second layer of protection.
- **Error handling:** Expected business outcomes (`not_found`, `insufficient`) are returned by the service and mapped to HTTP responses. Unexpected failures are thrown, logged by relevant error handlers, or handled by Fastify.
- **Database integrity:** Primary keys prevent duplicate identifiers, the foreign key requires an existing SKU, and check constraints enforce valid stock, quantity, and status values.

## 11. Common Commands and Troubleshooting

### PostgreSQL

```sh
# Homebrew service commands (for the postgresql@17 formula)
brew services start postgresql@17
brew services stop postgresql@17
brew services list | grep postgresql
pg_isready -h localhost -p 5432

# Connect to the default maintenance database
psql -h localhost -p 5432 -U "$USER" -d postgres

# List databases
psql -h localhost -p 5432 -U "$USER" -d postgres -c "\l"

# Create the project databases (only if they do not already exist)
createdb -h localhost -p 5432 -U "$USER" quince_interview
createdb -h localhost -p 5432 -U "$USER" quince_interview_test
```

### Project and Git

```sh
npm ci
npm run dev
npm run build
npm start
npm test
npm run test:integration
npm run typecheck

git status
git pull
git add README.md .env.example
git commit -m "docs: update project guide"
git push
```

`git pull` and `git push` require a configured remote and branch.

### Common problems

| Symptom | Likely cause and fix |
| --- | --- |
| `ECONNREFUSED` / health returns `503` | Start PostgreSQL, then check `pg_isready`. Confirm `PGHOST` and `PGPORT` match the server. |
| `role "... " does not exist` or password authentication fails | Set `PGUSER` to an existing PostgreSQL role. If password auth is enabled, set `PGPASSWORD` in your local ignored `.env`, then source it again. |
| `database "quince_interview" does not exist` | Create the development database, then apply `001_initial_schema.sql` to it. |
| `relation "inventory" does not exist` | The migration was not applied to the database selected by `PGDATABASE`; check `SELECT current_database();` and apply the migration to the intended database. |
| Integration test refuses to write | It is connected to a database other than `quince_interview_test`. Run `npm run test:integration`; do not remove the test database safety check. |
| `relation already exists` while applying `001_initial_schema.sql` | The initial migration has already been applied. Do not rerun it on that database; add a new migration for schema changes. |
| `npm start` cannot find `dist/server.js` | Run `npm run build` before `npm start`. |

## 12. Current Limitations and Future Improvements

Implemented now:

- Health check and reservation creation.
- Inventory decrement, reservation insert, transaction rollback, and PostgreSQL-backed concurrency protection.
- Unit/API and integration tests.

Not implemented:

- Reservation cancellation or an API for changing `CONFIRMED` to `CANCELLED`.
- Reservation expiration or automatic stock release.
- Idempotency keys to make client retries safe from duplicate reservations.
- Authentication or authorization.
- API endpoints for creating, updating, or querying inventory.

Before production deployment, consider adding authentication, idempotency, a tracked migration runner, explicit graceful shutdown, secure secret management, TLS, monitoring, rate limits, and deployment-specific health/readiness checks. These are not provided by the current project.
