// The API: its routes, and `handle()` to call it. `npm start` serves it.
import * as customers from './customers.ts'
import * as invoices from './invoices.ts'
import type { Store } from './store.ts'
import { type Response, Router } from './web.ts'

const router = new Router()
router.add('GET', '/api/customers', customers.listCustomers)
router.add('GET', '/api/customers/(?<customerId>\\d+)', customers.getCustomer)
router.add('DELETE', '/api/customers/(?<customerId>\\d+)', customers.deleteCustomer)
router.add('GET', '/api/invoices', invoices.listInvoices)
router.add('GET', '/api/invoices/search', invoices.searchInvoices)
router.add('GET', '/api/invoices/(?<invoiceId>\\d+)', invoices.getInvoice)
router.add('POST', '/api/invoices/(?<invoiceId>\\d+)/void', invoices.voidInvoice)
router.add('POST', '/api/invoices/(?<invoiceId>\\d+)/share', invoices.shareInvoice)
router.add('DELETE', '/api/invoices/(?<invoiceId>\\d+)/share', invoices.revokeInvoiceShares)
// A share token is 32 random bytes, base64url: 43 characters
router.add('GET', '/shared/invoices/(?<token>[A-Za-z0-9_-]{43})', invoices.sharedInvoice)

// Call the API: a status and a JSON-ready body
export function handle(
  db: Store,
  method: string,
  url: string,
  headers?: Record<string, string>,
  body?: Record<string, unknown>
): Response {
  return router.handle(db, method, url, headers, body)
}
