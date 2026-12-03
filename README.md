# Billing API

The API behind a small invoicing app for businesses: each organisation sees its own
customers and invoices; admins can do more than members. `PULL_REQUEST.md` describes the
change waiting for review: `src/invoices.ts` and its routes in `src/app.ts`.

How to run (Node 22.12+): `npm install`, then

- Tests: `npm test` and `npm run typecheck`
- Dev server: `npm start`, with seeded users: `alice-session` (Acme admin), `bob-session`
  (Acme member), `gina-session` (Globex admin) as Bearer tokens. `npm start` sets
  `SEED_DEMO_DATA=1`. Without it the database starts empty, and with `NODE_ENV=production`
  the server refuses to seed at all.

## Files

- `src/app.ts`: the routes and `handle()`, which calls the API (the tests use it)
- `src/server.ts` and `src/http.ts`: the dev server, and the Node HTTP adapter it uses
- `src/web.ts`: requests, responses, errors and routing
- `src/tokens.ts`: secret tokens (sessions, share links), stored only as hashes
- `src/auth.ts`: the signed-in user and the admin check
- `src/store.ts`: the SQLite schema (sql.js, in memory) and seed data
- `src/customers.ts`: customer endpoints
- `src/invoices.ts`: invoice endpoints (the pull request)
