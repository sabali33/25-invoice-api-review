import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handle } from './app.ts'
import { openDatabase, type Row, type Store } from './store.ts'

const ALICE = { Authorization: 'Bearer alice-session' } // Acme admin
const BOB = { Authorization: 'Bearer bob-session' } // Acme member

let db: Store
beforeEach(async () => {
  db = await openDatabase()
})
afterEach(() => {
  vi.useRealTimers()
})

const numbers = (body: unknown) => (body as Row[]).map((row) => row.number)

describe('customers', () => {
  it('lists only the caller’s customers', () => {
    const response = handle(db, 'GET', '/api/customers', ALICE)
    expect((response.body as Row[]).map((c) => c.name)).toEqual(['Hooli', 'Initech'])
  })

  it('doesn’t find another organisation’s customer', () => {
    expect(handle(db, 'GET', '/api/customers/3', ALICE).status).toBe(404)
  })

  it('lets only admins delete customers', () => {
    expect(handle(db, 'DELETE', '/api/customers/2', BOB).status).toBe(403)
    expect(handle(db, 'DELETE', '/api/customers/2', ALICE).status).toBe(200)
  })

  it('needs a session', () => {
    expect(handle(db, 'GET', '/api/customers').status).toBe(401)
  })
})

describe('invoices', () => {
  it('lists invoices by status', () => {
    expect(numbers(handle(db, 'GET', '/api/invoices?status=open', ALICE).body)).toEqual(['ACME-0001', 'ACME-0003'])
  })

  it('searches by number', () => {
    expect(numbers(handle(db, 'GET', '/api/invoices/search?q=0003', BOB).body)).toEqual(['ACME-0003'])
  })

  it('treats search text as text, not SQL or wildcards', () => {
    const search = (q: string) => handle(db, 'GET', `/api/invoices/search?q=${encodeURIComponent(q)}`, BOB)
    expect(numbers(search("' OR 1=1 --").body)).toEqual([])
    expect(numbers(search("' UNION SELECT token,0,0,0,0,0 FROM sessions--").body)).toEqual([])
    expect(numbers(search('%').body)).toEqual([])
    expect(numbers(search('_').body)).toEqual([])
    expect(search('x'.repeat(51)).status).toBe(400)
  })

  it('gets an invoice', () => {
    const response = handle(db, 'GET', '/api/invoices/1', BOB)
    expect(response.status).toBe(200)
    expect((response.body as Row).number).toBe('ACME-0001')
    expect((response.body as Row).internal_note).toBe('Agreed 10% off next order')
  })

  it('doesn’t find another organisation’s invoice', () => {
    expect(handle(db, 'GET', '/api/invoices/4', BOB).status).toBe(404)
  })

  it('voids an open invoice', () => {
    expect((handle(db, 'POST', '/api/invoices/3/void', ALICE).body as Row).status).toBe('void')
    expect(handle(db, 'POST', '/api/invoices/2/void', ALICE).status).toBe(409)
  })

  it('lets only admins void invoices', () => {
    expect(handle(db, 'POST', '/api/invoices/1/void', BOB).status).toBe(403)
    expect((handle(db, 'GET', '/api/invoices/1', BOB).body as Row).status).toBe('open')
  })

  it('shows a shared invoice without signing in', () => {
    const { url } = handle(db, 'POST', '/api/invoices/1/share', ALICE).body as { url: string }
    const response = handle(db, 'GET', url)
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ number: 'ACME-0001', amount_cents: 120000, status: 'open', due_on: '2026-12-01' })
  })

  it('makes a new random link each time', () => {
    const share = () => (handle(db, 'POST', '/api/invoices/1/share', BOB).body as { url: string }).url
    const [first, second] = [share(), share()]
    expect(first).toMatch(/^\/shared\/invoices\/[A-Za-z0-9_-]{43}$/)
    expect(first).not.toBe(second)
  })

  it('shows nothing for a link it didn’t make', () => {
    const oldStyleToken = createHash('sha256').update('invoice:1').digest('hex')
    expect(handle(db, 'GET', `/shared/invoices/1?token=${oldStyleToken}`).status).toBe(404)
    expect(handle(db, 'GET', `/shared/invoices/${'A'.repeat(43)}`).status).toBe(404)
  })

  it('expires links after 60 days', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
    const share = handle(db, 'POST', '/api/invoices/1/share', ALICE).body as { url: string; expires_at: string }
    expect(share.expires_at).toBe('2027-01-30T00:00:00.000Z')

    vi.setSystemTime(new Date('2027-01-29T23:59:59Z'))
    expect(handle(db, 'GET', share.url).status).toBe(200)
    vi.setSystemTime(new Date('2027-01-30T00:00:00Z'))
    expect(handle(db, 'GET', share.url).status).toBe(404)
  })

  it('revokes every link to an invoice', () => {
    const share = () => (handle(db, 'POST', '/api/invoices/1/share', ALICE).body as { url: string }).url
    const [first, second] = [share(), share()]
    expect(handle(db, 'DELETE', '/api/invoices/1/share', BOB).body).toEqual({ id: 1, revoked: 2 })
    expect(handle(db, 'GET', first).status).toBe(404)
    expect(handle(db, 'GET', second).status).toBe(404)
    expect(handle(db, 'GET', share()).status).toBe(200)
  })
})
