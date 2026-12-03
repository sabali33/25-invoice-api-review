// Who is calling: every API call but the public ones carries
// `Authorization: Bearer <session token>`.
import type { Store } from './store.ts'
import { HttpError, type Request } from './web.ts'

export type User = { id: number; org_id: number; email: string; role: 'admin' | 'member' }

// The signed-in user, or a 401
export function currentUser(db: Store, request: Request): User {
  const token = (request.headers.authorization ?? '').replace(/^Bearer /, '').trim()
  const user = db.get(
    'SELECT users.id, users.org_id, users.email, users.role FROM sessions' +
      ' JOIN users ON users.id = sessions.user_id WHERE sessions.token = ?',
    [token]
  )
  if (!user) throw new HttpError(401, 'Sign in first')
  return user as User
}

export function requireAdmin(user: User) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only admins can do this')
}
