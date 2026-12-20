# SecureBank

SecureBank is a self-contained portfolio banking demo: it does not connect to payment rails or external banks. It demonstrates secure authentication, account balances, an append-only ledger, atomic internal transfers, idempotency, and a small admin/fraud workflow.

## Architecture

- `server/`: Express + TypeScript REST API, PostgreSQL via `pg`, JWT access/refresh tokens, bcrypt passwords, Zod validation.
- `client/`: React + TypeScript + Tailwind-style utility CSS (Vite), dashboard and admin views.
- PostgreSQL owns invariants with foreign keys, positive amount constraints, and immutable ledger rows.

## Atomicity and idempotency

`POST /api/transfers` requires `Idempotency-Key`. The service starts `BEGIN`, inserts the key into `transfer_requests` (a unique `(user_id, key)` constraint makes retries deterministic), locks both accounts in sorted ID order with `FOR UPDATE`, validates ownership, frozen state, balance, and fraud rules, then debits/credits and appends two ledger rows. It commits once everything succeeds; any error rolls back all changes. A repeated key returns the stored original response without a second transfer.

The ledger is append-only by API design and database trigger: rows are never updated or deleted. Each row stores the resulting balance for its account.

## Run locally

1. Copy `.env.example` to `.env` and set strong secrets.
2. Run `docker compose up --build` (client: http://localhost:5173, API: http://localhost:4001/health).
3. Or run PostgreSQL with `npm run db:up`, then `npm install`, `npm run dev`.
4. Test with `npm test`.

The first registered user is a normal customer. To make an admin, update `users.role` to `admin` in the local database.

## Deployment

The repository includes `render.yaml` for the API and `client/vercel.json` for the frontend. Create a hosted PostgreSQL database on Neon or Supabase and run `server/src/db/schema.sql` against it. Deploy `server/` as a Render web service with `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL`, `FRAUD_TRANSFER_THRESHOLD`, and `FRAUD_TRANSFERS_PER_MINUTE`. Deploy `client/` to Vercel and set `VITE_API_URL` to the Render API URL ending in `/api` (for example, `https://securebank-api.onrender.com/api`). The API `CLIENT_URL` must equal the Vercel site URL so CORS allows the frontend.

## Demo API

Register/login at `/api/auth/register` and `/api/auth/login`; use the returned access token as `Authorization: Bearer ...`. Transfer with `{ fromAccountId, toAccountId, amount, category, description }` and an `Idempotency-Key` header. Admin routes are under `/api/admin`.
