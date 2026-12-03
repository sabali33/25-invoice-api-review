// The small web layer: requests, responses, errors and routing. No framework.
import type { Store } from './store.ts'

export type Request = {
  method: string
  path: string
  query: Record<string, string>
  headers: Record<string, string>
  body: Record<string, unknown>
}

export type Response = { status: number; body: unknown }

export class HttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type Handler = (db: Store, request: Request, params: Record<string, string>) => unknown

export class Router {
  private readonly routes: { method: string; pattern: RegExp; handler: Handler }[] = []

  add(method: string, pattern: string, handler: Handler) {
    this.routes.push({ method, pattern: new RegExp(`^${pattern}$`), handler })
  }

  handle(
    db: Store,
    method: string,
    url: string,
    headers: Record<string, string> = {},
    body: Record<string, unknown> = {}
  ): Response {
    const parsed = new URL(url, 'http://localhost')
    const request: Request = {
      method,
      path: parsed.pathname,
      query: Object.fromEntries(parsed.searchParams),
      // Header names are case-insensitive
      headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
      body
    }
    for (const route of this.routes) {
      const match = route.pattern.exec(request.path)
      if (match && route.method === method) {
        try {
          return { status: 200, body: route.handler(db, request, match.groups ?? {}) }
        } catch (error) {
          if (error instanceof HttpError) return { status: error.status, body: { error: error.message } }
          throw error
        }
      }
    }
    return { status: 404, body: { error: 'Not found' } }
  }
}
