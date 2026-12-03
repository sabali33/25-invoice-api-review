# Billing API

A multi-tenant invoicing API. Each organisation sees only its own customers and invoices;
admins can do more than members. Small and framework-free on purpose: plain Node `http`, a
~60-line router in `src/web.ts`, and SQLite via sql.js (in memory).

## Commands

- `npm test`: Vitest, runs `src/*.test.ts`
- `npm run typecheck`: `tsc` (no emit, `strict`)
- `npm start`: dev server on http://localhost:8000 (Node 22.12+ type stripping, no build step)
  - It sets `SEED_DEMO_DATA=1`, which seeds the Bearer tokens `alice-session` (Acme admin),
    `bob-session` (Acme member) and `gina-session` (Globex admin)
  - Demo data is opt-in: `openDatabase()` is empty unless called with `{ seeded: true }`, and
    `wantsDemoData` refuses to seed under `NODE_ENV=production`

Run both `npm test` and `npm run typecheck` before calling a change done.

## Layout

| File | Role |
| --- | --- |
| `src/server.ts` | Entry point: opens the database (seeded only on request) and listens on :8000 |
| `src/http.ts` | `createHttpServer(db)`: Node `http` adapter that reads the body, calls `handle()`, and turns uncaught errors into a 500 |
| `src/app.ts` | Route table, plus `handle()`, the single entry point (the tests call it too) |
| `src/web.ts` | `Request`, `Response`, `HttpError`, `Router` |
| `src/auth.ts` | `currentUser()` (session token → user, or 401), `requireAdmin()` (or 403), `createSession()` |
| `src/tokens.ts` | `newToken()`, `hashToken()`, `daysAfter()`: every secret token goes through these |
| `src/store.ts` | Schema, seed data, `Store` wrapper (`all` / `get` / `run`) |
| `src/customers.ts`, `src/invoices.ts` | One module per resource, exporting its handlers |
| `src/api.test.ts` | API tests through `handle()` |
| `src/http.test.ts` | HTTP-layer tests (body limits, headers) against a real server on a random port |

`src/customers.ts` is the reference implementation for a resource module. `src/invoices.ts` is
an open pull request (see `PULL_REQUEST.md`). It is still under review and does not follow
every rule below, so don't copy patterns from it.

## TypeScript and modules

- Node runs the `.ts` files directly (type stripping), so `tsconfig` has `erasableSyntaxOnly`:
  - No `enum`, `namespace`, or constructor parameter properties. Declare fields and assign
    them in the constructor, as `Store` and `HttpError` do. Use string-literal unions
    (`'admin' | 'member'`) instead of enums.
  - Relative imports include the `.ts` extension: `import { currentUser } from './auth.ts'`.
  - Import types with `import type` or inline `type`: `import { HttpError, type Request } from './web.ts'`.
  - Node built-ins use the `node:` prefix (`node:crypto`, `node:http`).
- ESM only (`"type": "module"`). Top-level `await` is fine (see `server.ts`).
- Prefer `type` aliases over `interface`. Use classes only where they hold state (`Store`, `Router`, `HttpError`).
- Named exports only, no default exports.
- Dependencies are pinned to exact versions (no `^`). Don't add a framework or ORM.

## Formatting

There's no formatter config, so match the existing code:

- 2-space indent, single quotes, **no semicolons**, **no trailing commas**
- Lines up to ~120 characters. Split long SQL with `+` or a template literal.
- Template literals for interpolation. Double quotes only around SQL that contains single quotes.
- `const` by default. `let` only when the value is reassigned.

## Comments and naming

- Every file starts with a one- or two-line comment saying what the module is, in plain
  English (`// Customers of an organisation.`).
- Comments explain *why* or state a contract (`// Public: no sign-in, the token in the link is
  the permission`). They don't narrate the code.
- British spelling in prose and messages: "organisation".
- Functions are `camelCase` verbs named after the endpoint (`listCustomers`, `getCustomer`,
  `deleteCustomer`). Module-level constants are `UPPER_SNAKE_CASE`.
- DB columns and the JSON bodies built from rows are `snake_case` (`org_id`, `amount_cents`,
  `due_on`). Money is integer cents. Dates are ISO `YYYY-MM-DD` text.

## Writing an endpoint

1. Write the handler in the resource module with the `Handler` signature from `web.ts`:

   ```ts
   export function getThing(db: Store, request: Request, { thingId }: Record<string, string>) {
     const user = currentUser(db, request)
     const row = db.get('SELECT id, name FROM things WHERE id = ? AND org_id = ?', [Number(thingId), user.org_id])
     if (!row) throw new HttpError(404, 'Thing not found')
     return row
   }
   ```

2. Register it in `src/app.ts` with a named group: `router.add('GET', '/api/things/(?<thingId>\\d+)', things.getThing)`.
   The first match wins. Patterns are anchored (`^…$`) automatically.
3. Add tests to `src/api.test.ts`.

Handler rules:

- Return the JSON body. Success is always 200. For any other status, `throw new HttpError(status, message)`.
  The message is a short sentence for the user, with no trailing period ("Customer not found", "Only admins can do this").
- Path params arrive as strings. Convert them with `Number(...)` before querying.
- Return rows as they are, or a small object for actions: `{ deleted: id }`, `{ id, status }`.

## Security rules (non-negotiable)

These guard tenant isolation. A test passing doesn't mean the rule is met.

- **Authenticate first.** Every non-public handler starts with `const user = currentUser(db, request)`.
  Public routes live under `/shared/...` and carry a `// Public: ...` comment saying what grants access instead.
- **Authorize on the server.** Admin-only actions call `requireAdmin(user)` right after
  `currentUser`. A frontend hiding a button is not authorization.
- **Scope every query to the organisation.** Every read *and* write on an org-owned table
  (`customers`, `invoices`, …) includes `AND org_id = ?` with `user.org_id`, including lookups by id.
  Another organisation's record returns **404, not 403**, so its existence isn't revealed.
- **Always parameterize SQL.** Pass values as `?` params to `db.all` / `db.get` / `db.run`. Never
  interpolate request data (query, params, body, headers) into SQL, not even numbers. Only
  module-level constants, such as a column list, may be interpolated.
- **Select explicit columns.** No `SELECT *` for data returned to a client. `invoices.internal_note`
  is for the organisation's own staff only and must never reach public or customer-facing responses.
- **Use random tokens, stored as hashes.** Make every secret token (sessions, share links) with
  `newToken()` from `src/tokens.ts`, and store and look it up only by `hashToken(token)`. Give it an
  `expires_at` and check it in the query. Never derive a token from public data, and never store a
  raw token.
- Use `db.run(...)`'s return value (rows changed) to turn a missing or out-of-org write into a 404.

## Database

- The schema and seed data live in `src/store.ts` as SQL strings. Add tables or columns there, with
  `NOT NULL`, `REFERENCES` and `CHECK` constraints where they apply. Org-owned tables get
  `org_id INTEGER NOT NULL REFERENCES orgs(id)`.
- `Store.get` returns `Row | undefined`, `Store.all` returns `Row[]`, and `Store.run` returns the number of rows changed.
- Seed changes affect test expectations. Keep the two-org setup (Acme: alice admin, bob member;
  Globex: gina admin) so cross-tenant tests stay possible.

## Tests

- Vitest, in-process: call `handle(db, method, url, headers?, body?)` and assert on `status` / `body`.
  No HTTP server and no mocks. Only behaviour of the HTTP layer itself (`src/http.ts`) is tested
  over real HTTP, in `src/http.test.ts`.
- A fresh seeded database for every test: `beforeEach(async () => { db = await openDatabase({ seeded: true }) })`.
- Auth via header constants: `ALICE` (Acme admin), `BOB` (Acme member). Add `GINA` for Globex when needed.
- One `describe` per resource. `it(...)` names are plain-English sentences about behaviour
  ("lets only admins delete customers", "doesn't find another organisation's customer").
- For every endpoint, test the happy path **and** the access rules: no session → 401,
  member on an admin action → 403, another org's id → 404. Also check that sensitive
  fields (such as `internal_note`) are absent where they should be.
- Cast response bodies at the assertion: `(response.body as Row).number`.

## Making changes

- **Read first.** Before editing a module, read it and its callers. Match what's there over
  general habits.
- **Keep the change small and on topic.** Do only what was asked. No drive-by refactors,
  renames, reformatting or "while I'm here" fixes. Mention them in your reply instead.
- **A feature is complete only with all its parts.** A new endpoint means the handler, the route
  in `app.ts`, and tests (happy path plus 401/403/404 cases), all in the same change.
- **Never weaken tests to get green.** Don't delete, skip (`it.skip`, `.only`) or loosen an
  assertion to make a failure go away. Fix the code, or explain why the test is wrong and ask first.
- **Ask before adding a dependency.** If one is approved, pin the exact version and say why in the
  commit message.
- **Keep docs in step.** A new module or command goes into `README.md` (Files list) and this file's Layout table.
- **Check against the security rules** above before calling a change done. Walk through each
  one for every handler you touched.
- **Report honestly.** Say what you ran and what it printed. Don't write "all tests pass" unless
  you ran `npm test` and `npm run typecheck` in this change and both passed.

## Committing

- **Commit only when asked.** Never commit to `main`. Create a branch first, named
  `<type>/<short-kebab-description>`, using the commit types below: `feat/invoice-endpoints`,
  `fix/invoice-org-scope`.
- **Before every commit**, run `npm test` and `npm run typecheck` and make sure both pass. Don't
  commit red, and never use `--no-verify`.
- **One logical change per commit**, with its tests in the same commit. Separate unrelated fixes
  into their own commits.
- **Stage files by name** (`git add src/invoices.ts src/api.test.ts`), never `git add -A` / `git add .`.
  Check `git status` and `git diff --staged` before committing. Never commit `node_modules/`,
  `.env` or other secrets, or editor files. Commit `package-lock.json` only when dependencies
  deliberately changed.
- **Message format:** [Conventional Commits](https://www.conventionalcommits.org).
  - Subject: `<type>: <summary>`, with a lowercase imperative summary, no trailing period,
    ≤ 72 characters in total. Choose the type for what the commit actually does:

    | Type | Use for |
    | --- | --- |
    | `feat` | A new endpoint or behaviour callers can see |
    | `fix` | A bug fix, including security fixes |
    | `test` | Adding or correcting tests only |
    | `refactor` | Code change with no behaviour change |
    | `docs` | README, CLAUDE.md, comments only |
    | `chore` | Dependencies, config, tooling, `.gitignore` |
    | `perf` | Performance improvement |

    Examples: `feat: add invoice endpoints`, `fix: scope invoice lookups to the caller's organisation`,
    `chore: ignore node_modules`.
  - An optional scope names the resource or module: `fix(invoices): parameterize search query`.
  - A breaking API change (a removed or renamed field, endpoint or status code) gets a `!` after
    the type, `feat!: …`, plus a `BREAKING CHANGE:` footer explaining the change.
  - If a commit needs two types, it's two commits.
  - No `Co-Authored-By` or other AI-attribution trailers in commit messages.
  - Blank line, then a body wrapped at 72 that explains *why*, plus anything a reviewer must know.
    Spell out any change to authentication, authorization, org scoping or exposed fields.
- **Don't rewrite shared history.** No amending, rebasing or force-pushing commits that are already
  pushed, unless asked.

## Pull requests

- The title uses the same `<type>: <summary>` format as the main commit (`feat: add invoice endpoints`). The description follows `PULL_REQUEST.md`'s layout:
  a one-paragraph summary, then **Endpoints** (method, path, who may call it), **Files**, and
  **Testing** (the commands you ran and their result).
- Add a **Security** section for any API change. For each endpoint, give who can call it, how it's
  scoped to the organisation, and which fields it returns.
- Don't hide trade-offs. If something is intentionally left out or deferred, say so.
