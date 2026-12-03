import type { AddressInfo, Server } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHttpServer } from './http.ts'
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
})
