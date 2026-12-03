// Who is calling: every API call but the public ones carries
// `Authorization: Bearer <session token>`.
import type { Store } from './store.ts'
import { daysAfter, hashToken, newToken } from './tokens.ts'
import { HttpError, type Request } from './web.ts'

export type User = { id: number; org_id: number; email: string; role: 'admin' | 'member' }

const SESSION_DAYS = 30

// A new session for the user, for the sign-in flow: returns the token, which is shown only
// this once. Only its hash is stored
export function createSession(db: Store, userId: number): string {
  const token = newToken()
  const now = new Date()
  db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [
    hashToken(token),
    userId,
    now.toISOString(),
    daysAfter(now, SESSION_DAYS).toISOString()
  ])
  return token
}

// The signed-in user, or a 401 for a missing, unknown or expired session
export function currentUser(db: Store, request: Request): User {
  const token = (request.headers.authorization ?? '').replace(/^Bearer /, '').trim()
  const user = db.get(
    'SELECT users.id, users.org_id, users.email, users.role FROM sessions' +
      ' JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?',
    [hashToken(token), new Date().toISOString()]
  )
  if (!user) throw new HttpError(401, 'Sign in first')
  return user as User
}

export function requireAdmin(user: User) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only admins can do this')
}
