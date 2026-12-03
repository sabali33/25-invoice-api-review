# Add invoice endpoints

*Written by the coding assistant, waiting for review.*

Adds the invoices API the new billing page needs (frontend in a separate PR).

## Endpoints
- `GET /api/invoices?status=open|paid|void`: the organisation's invoices.
- `GET /api/invoices/search?q=...`: search by invoice number.
- `GET /api/invoices/<id>`: one invoice, with its internal note, for the invoice page.
- `POST /api/invoices/<id>/void`: void an open invoice. Voiding is for admins: the frontend
  only shows the Void button to admins.
- `POST /api/invoices/<id>/share`: a link the organisation can email to its customer, who sees
  the invoice without an account (`GET /shared/invoices/<id>?token=...`). The token is derived
  from the invoice, so links need no new table and never break.

## Files
- `src/invoices.ts` (new)
- `src/app.ts`: routes for the endpoints above
- `src/api.test.ts`: tests for each endpoint

## Testing
All tests pass (`npm test`).
