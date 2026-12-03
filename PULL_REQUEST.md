# feat: add invoice endpoints

*Written by the coding assistant, waiting for review. Revised after a security review.*

Adds the invoices API the new billing page needs (frontend in a separate PR). Every endpoint
except the shared-link page needs a session and only sees the caller's organisation.

## Endpoints
- `GET /api/invoices?status=open|paid|void`: the organisation's invoices. Any member.
- `GET /api/invoices/search?q=...`: search by invoice number (at most 50 characters). Any member.
- `GET /api/invoices/<id>`: one invoice, with its internal note, for the invoice page. Any member.
- `POST /api/invoices/<id>/void`: void an open invoice. **Admins only** (403 for members), checked
  on the server.
- `POST /api/invoices/<id>/share`: a new link the organisation can email to its customer, who sees
  the invoice without an account: `{ url: "/shared/invoices/<token>", expires_at }`. Any member.
  Links expire after **60 days**. Share again to get a fresh one.
- `DELETE /api/invoices/<id>/share`: revoke every live link to the invoice (`{ id, revoked }`).
  Any member.
- `GET /shared/invoices/<token>`: public, no sign-in. Returns only `number`, `amount_cents`,
  `status` and `due_on`.

## Security
- **Sign-in:** every `/api/invoices` endpoint calls `currentUser`, so no session or an unknown one gets a 401.
- **Organisation scoping:** every query, reads and writes, matches `org_id` to the caller.
  Another organisation's invoice is a 404, not a 403, so its existence isn't revealed.
- **SQL:** everything is a bound parameter. Search text is escaped so `%` and `_` match themselves.
- **Fields:** lists and searches leave out `internal_note`. The invoice page includes it for the
  organisation's own staff. The shared page uses an allowlist (`SHARED_FIELDS`), so a new column
  stays private by default.
- **Share links:** 32 random bytes, base64url, in the URL path. Only a SHA-256 hash is stored, in
  `invoice_shares`, with `expires_at` (60 days) and `revoked_at`. An unknown, expired or revoked link
  is the same 404.
- **Not in this PR:** `Referrer-Policy` / `Cache-Control: no-store` headers for `/shared/*`,
  request size limits, rate limiting, hashed session tokens. These are planned before production.

## Files
- `src/invoices.ts` (new)
- `src/app.ts`: routes for the endpoints above
- `src/store.ts`: `invoice_shares` table
- `src/api.test.ts`: tests for each endpoint, including 401, 403 and cross-organisation 404s

## Testing
`npm test`: 29 passed. `npm run typecheck`: no errors.
