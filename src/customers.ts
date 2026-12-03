// Customers of an organisation.
import { currentUser, requireAdmin } from './auth.ts'
import type { Store } from './store.ts'
import { HttpError, type Request } from './web.ts'

export function listCustomers(db: Store, request: Request) {
  const user = currentUser(db, request)
  return db.all('SELECT id, name, email FROM customers WHERE org_id = ? ORDER BY name', [user.org_id])
}

export function getCustomer(db: Store, request: Request, { customerId }: Record<string, string>) {
  const user = currentUser(db, request)
  const row = db.get('SELECT id, name, email FROM customers WHERE id = ? AND org_id = ?', [
    Number(customerId),
    user.org_id
  ])
  if (!row) throw new HttpError(404, 'Customer not found')
  return row
}

export function deleteCustomer(db: Store, request: Request, { customerId }: Record<string, string>) {
  const user = currentUser(db, request)
  requireAdmin(user)
  const deleted = db.run('DELETE FROM customers WHERE id = ? AND org_id = ?', [Number(customerId), user.org_id])
  if (deleted === 0) throw new HttpError(404, 'Customer not found')
  return { deleted: Number(customerId) }
}
