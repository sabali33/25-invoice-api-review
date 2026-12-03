// A development server on http://localhost:8000. `npm start` seeds it with demo data.
// Try: curl -H 'Authorization: Bearer alice-session' localhost:8000/api/invoices
import { createHttpServer } from './http.ts'
import { openDatabase, wantsDemoData } from './store.ts'

const db = await openDatabase({ seeded: wantsDemoData(process.env) })

createHttpServer(db).listen(8000, 'localhost', () => console.log('Serving on http://localhost:8000'))
