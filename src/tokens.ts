// Secret tokens, for sessions and share links: random, and stored only as a hash, so a copy of
// the database can't be used to sign in or open a link.
import { createHash, randomBytes } from 'node:crypto'

// 32 random bytes, base64url: 43 characters
export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function daysAfter(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}
