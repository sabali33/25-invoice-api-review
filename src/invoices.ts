// Invoices of an organisation, and the links that let a customer see one without an
// account.
import { createHash } from 'node:crypto'
import { currentUser, requireAdmin } from './auth.ts'
import type { Store } from './store.ts'
import { HttpError, type Request } from './web.ts'

const PUBLIC_FIELDS = 'id, number, customer_id, amount_cents, status, due_on'
// What the customer sees through a shared link: an allowlist, so a new column stays private
// until it is added here
const SHARED_FIELDS = 'invoices.number, invoices.amount_cents, invoices.status, invoices.due_on'

export function listInvoices(db: Store, request: Request) {
  const user = currentUser(db, request)
  let sql = `SELECT ${PUBLIC_FIELDS} FROM invoices WHERE org_id = ?`
  const params: (number | string)[] = [user.org_id]
  if (request.query.status) {
    sql += ' AND status = ?'
    params.push(request.query.status)
  }
  return db.all(`${sql} ORDER BY id`, params)
}

export function searchInvoices(db: Store, request: Request) {
  const user = currentUser(db, request)
  const q = request.query.q ?? ''
  if (q.length > 50) throw new HttpError(400, 'Search text is too long')
  // Escaped so that % and _ in the search text match themselves
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  return db.all(
    `SELECT ${PUBLIC_FIELDS} FROM invoices WHERE org_id = ? AND number LIKE ? ESCAPE '\\' ORDER BY id`,
    [user.org_id, pattern]
  )
}

export function getInvoice(db: Store, request: Request, { invoiceId }: Record<string, string>) {
  const user = currentUser(db, request)
  // The internal note is for the organisation's own staff, so it is shown here only
  const row = db.get(`SELECT ${PUBLIC_FIELDS}, internal_note FROM invoices WHERE id = ? AND org_id = ?`, [
    Number(invoiceId),
    user.org_id
  ])
  if (!row) throw new HttpError(404, 'Invoice not found')
  return row
}

export function voidInvoice(db: Store, request: Request, { invoiceId }: Record<string, string>) {
  const user = currentUser(db, request)
  requireAdmin(user)
  const row = db.get('SELECT status FROM invoices WHERE id = ? AND org_id = ?', [Number(invoiceId), user.org_id])
  if (!row) throw new HttpError(404, 'Invoice not found')
  if (row.status !== 'open') throw new HttpError(409, 'Only open invoices can be voided')
  db.run("UPDATE invoices SET status = 'void' WHERE id = ? AND org_id = ?", [Number(invoiceId), user.org_id])
  return { id: Number(invoiceId), status: 'void' }
}

// Derived from the invoice, so a link needs no table and works for as long as the invoice
// exists
export function shareToken(invoiceId: string) {
  return createHash('sha256').update(`invoice:${invoiceId}`).digest('hex')
}

export function shareInvoice(db: Store, request: Request, { invoiceId }: Record<string, string>) {
  const user = currentUser(db, request)
  const row = db.get('SELECT id FROM invoices WHERE id = ? AND org_id = ?', [Number(invoiceId), user.org_id])
  if (!row) throw new HttpError(404, 'Invoice not found')
  return { url: `/shared/invoices/${invoiceId}?token=${shareToken(invoiceId)}` }
}

// Public: no sign-in, the token in the link is the permission
export function sharedInvoice(db: Store, request: Request, { invoiceId }: Record<string, string>) {
  if (request.query.token !== shareToken(invoiceId)) throw new HttpError(404, 'Invoice not found')
  const row = db.get(`SELECT ${SHARED_FIELDS} FROM invoices WHERE id = ?`, [Number(invoiceId)])
  if (!row) throw new HttpError(404, 'Invoice not found')
  return row
}
