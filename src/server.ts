// A development server on http://localhost:8000. `npm start` seeds it with demo data.
// Try: curl -H 'Authorization: Bearer alice-session' localhost:8000/api/invoices
import { createServer } from 'node:http'
import { handle } from './app.ts'
import { openDatabase, wantsDemoData } from './store.ts'

const db = await openDatabase({ seeded: wantsDemoData(process.env) })

createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
  })
  req.on('end', () => {
    const headers = Object.fromEntries(
      Object.entries(req.headers).map(([key, value]) => [key, String(value)])
    )
    let response
    try {
      response = handle(db, req.method ?? 'GET', req.url ?? '/', headers, raw ? JSON.parse(raw) : {})
    } catch (error) {
      console.error(error)
      response = { status: 500, body: { error: 'Something went wrong' } }
    }
    res.writeHead(response.status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(response.body))
  })
}).listen(8000, 'localhost', () => console.log('Serving on http://localhost:8000'))
