// The HTTP adapter: turns Node requests into `handle()` calls, and responses into JSON.
import { createServer, type Server, type ServerResponse } from 'node:http'
import { handle } from './app.ts'
import type { Store } from './store.ts'
import type { Response } from './web.ts'

// Bodies are small JSON objects; anything bigger is refused before it is held in memory
export const MAX_BODY_BYTES = 100 * 1024

export function createHttpServer(db: Store): Server {
  const server = createServer((req, res) => {
    let finished = false
    // Answer at once and drop the connection, rather than read the rest of the body
    const refuse = (status: number, error: string) => {
      finished = true
      res.setHeader('Connection', 'close')
      send(res, { status, body: { error } })
      res.on('finish', () => req.destroy())
    }

    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES) return refuse(413, 'Request body is too large')

    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      if (finished) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) return refuse(413, 'Request body is too large')
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (finished) return
      const body = parseBody(Buffer.concat(chunks).toString('utf8'))
      if (!body) return refuse(400, 'Request body must be a JSON object')
      const headers = Object.fromEntries(Object.entries(req.headers).map(([key, value]) => [key, String(value)]))
      let response: Response
      try {
        response = handle(db, req.method ?? 'GET', req.url ?? '/', headers, body)
      } catch (error) {
        console.error(error)
        response = { status: 500, body: { error: 'Something went wrong' } }
      }
      send(res, response)
    })
  })
  // Slow or stalled clients can't hold connections open (Node's default is 5 minutes)
  server.headersTimeout = 10_000
  server.requestTimeout = 30_000
  return server
}

// An empty body is {}; anything else must be a JSON object, or this returns undefined
function parseBody(raw: string): Record<string, unknown> | undefined {
  if (!raw) return {}
  try {
    const body: unknown = JSON.parse(raw)
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

// On every response. Every response is private data, and /shared/ URLs carry a secret token
export const SECURITY_HEADERS = {
  // Never kept by browsers or proxies
  'Cache-Control': 'no-store',
  // A share link's token never leaks to another site through the Referer header
  'Referrer-Policy': 'no-referrer',
  // Browsers treat the body only as JSON
  'X-Content-Type-Options': 'nosniff'
}

function send(res: ServerResponse, response: Response) {
  res.writeHead(response.status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS })
  res.end(JSON.stringify(response.body))
}
