import { request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHttpServer, MAX_BODY_BYTES } from './http.ts'
import { openDatabase } from './store.ts'

const ALICE = { Authorization: 'Bearer alice-session' } // Acme admin

let server: Server
let base: string
beforeAll(async () => {
  server = createHttpServer(await openDatabase({ seeded: true }))
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})
afterAll(() => {
  server.close()
})

describe('HTTP server', () => {
  it('serves the API as JSON', async () => {
    const response = await fetch(`${base}/api/customers`, { headers: ALICE })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^application\/json/)
    expect(((await response.json()) as { name: string }[]).map((c) => c.name)).toEqual(['Hooli', 'Initech'])
  })

  it('passes on errors as JSON', async () => {
    const response = await fetch(`${base}/api/customers`)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'Sign in first' })
  })

  it('refuses a body over the limit', async () => {
    const response = await fetch(`${base}/api/invoices/1/share`, {
      method: 'POST',
      headers: ALICE,
      body: JSON.stringify({ padding: 'x'.repeat(MAX_BODY_BYTES) })
    })
    expect(response.status).toBe(413)
  })

  it('refuses a body over the limit that doesn’t declare its size', async () => {
    const response = await new Promise<{ status: number }>((resolve, reject) => {
      const req = request(`${base}/api/invoices/1/share`, { method: 'POST', headers: ALICE }, (res) => {
        res.resume()
        resolve({ status: res.statusCode ?? 0 })
      })
      req.on('error', reject)
      // Chunked, so there's no Content-Length to check up front
      for (let i = 0; i < 20; i++) req.write('x'.repeat(10 * 1024))
      req.end()
    })
    expect(response.status).toBe(413)
  })

  it('refuses a body that isn’t a JSON object', async () => {
    for (const body of ['{not json', '[1, 2]', 'null', '"text"']) {
      const response = await fetch(`${base}/api/invoices/1/share`, { method: 'POST', headers: ALICE, body })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'Request body must be a JSON object' })
    }
  })

  it('sends the security headers on every response', async () => {
    const share = await fetch(`${base}/api/invoices/1/share`, { method: 'POST', headers: ALICE })
    const { url } = (await share.json()) as { url: string }
    const responses = [
      share,
      await fetch(`${base}${url}`),
      await fetch(`${base}/api/customers`),
      await fetch(`${base}/nowhere`),
      await fetch(`${base}/api/invoices/1/share`, { method: 'POST', headers: ALICE, body: '{not json' })
    ]
    for (const response of responses) {
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('referrer-policy')).toBe('no-referrer')
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    }
  })

  it('doesn’t let slow clients hold connections open', () => {
    expect(server.headersTimeout).toBeLessThanOrEqual(10_000)
    expect(server.requestTimeout).toBeLessThanOrEqual(30_000)
  })
})
