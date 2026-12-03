// Invoices of an organisation, and the links that let a customer see one without an
// account.
import { createHash, randomBytes } from 'node:crypto'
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

const SHARE_LINK_DAYS = 60

// Only this hash of a share token is stored, so the table alone can't open any link
function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

// Any member can share: it is how the organisation sends an invoice to its customer. Each
// call makes a new random link, valid for SHARE_LINK_DAYS
export function shareInvoice(db: Store, request: Request, { invoiceId }: Record<string, string>) {
  const user = currentUser(db, request)
  const row = db.get('SELECT id FROM invoices WHERE id = ? AND org_id = ?', [Number(invoiceId), user.org_id])
  if (!row) throw new HttpError(404, 'Invoice not found')
  const token = randomBytes(32).toString('base64url')
  const now = new Date()
  const expiresAt = new Date(now.getTime() + SHARE_LINK_DAYS * 24 * 60 * 60 * 1000)
  db.run(
    'INSERT INTO invoice_shares (invoice_id, org_id, token_hash, created_by, created_at, expires_at)' +
      ' VALUES (?, ?, ?, ?, ?, ?)',
    [Number(invoiceId), user.org_id, hashToken(token), user.id, now.toISOString(), expiresAt.toISOString()]
  )
  return { url: `/shared/invoices/${token}`, expires_at: expiresAt.toISOString() }
}

// Ends every live link to the invoice, for instance after one went to the wrong address
export function revokeInvoiceShares(db: Store, request: Request, { invoiceId }: Record<string, string>) {
  const user = currentUser(db, request)
  const row = db.get('SELECT id FROM invoices WHERE id = ? AND org_id = ?', [Number(invoiceId), user.org_id])
  if (!row) throw new HttpError(404, 'Invoice not found')
  const revoked = db.run(
    'UPDATE invoice_shares SET revoked_at = ? WHERE invoice_id = ? AND org_id = ? AND revoked_at IS NULL',
    [new Date().toISOString(), Number(invoiceId), user.org_id]
  )
  return { id: Number(invoiceId), revoked }
}

// Public: no sign-in. The token in the link is the permission, as long as it is neither
// expired nor revoked. Every failure is the same 404, so a link reveals nothing
export function sharedInvoice(db: Store, _request: Request, { token }: Record<string, string>) {
  const row = db.get(
    `SELECT ${SHARED_FIELDS} FROM invoice_shares` +
      ' JOIN invoices ON invoices.id = invoice_shares.invoice_id AND invoices.org_id = invoice_shares.org_id' +
      ' WHERE invoice_shares.token_hash = ? AND invoice_shares.revoked_at IS NULL AND invoice_shares.expires_at > ?',
    [hashToken(token), new Date().toISOString()]
  )
  if (!row) throw new HttpError(404, 'Invoice not found')
  return row
}
