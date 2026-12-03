// The HTTP adapter: turns Node requests into `handle()` calls, and responses into JSON.
import { createServer, type Server, type ServerResponse } from 'node:http'
import { handle } from './app.ts'
import type { Store } from './store.ts'
import type { Response } from './web.ts'

export function createHttpServer(db: Store): Server {
  return createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      const headers = Object.fromEntries(Object.entries(req.headers).map(([key, value]) => [key, String(value)]))
      let response: Response
      try {
        response = handle(db, req.method ?? 'GET', req.url ?? '/', headers, raw ? JSON.parse(raw) : {})
      } catch (error) {
        console.error(error)
        response = { status: 500, body: { error: 'Something went wrong' } }
      }
      send(res, response)
    })
  })
}

function send(res: ServerResponse, response: Response) {
  res.writeHead(response.status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(response.body))
}
