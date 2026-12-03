// The database: SQLite (sql.js, in memory) for tests and the dev server, optionally seeded
// with two demo organisations.
import initSqlJs, { type Database } from 'sql.js'
import { hashToken } from './tokens.ts'

const SCHEMA = `
CREATE TABLE orgs (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id),
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member'))
);
-- Only a hash of each session token is kept; times are ISO 8601 UTC
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL
);
-- internal_note is for the organisation's own staff
CREATE TABLE invoices (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  number TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'paid', 'void')),
  due_on TEXT NOT NULL,
  internal_note TEXT NOT NULL DEFAULT ''
);
-- Links that let a customer see one invoice without an account. Only a hash of each token
-- is kept; times are ISO 8601 UTC
CREATE TABLE invoice_shares (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  org_id INTEGER NOT NULL REFERENCES orgs(id),
  token_hash TEXT NOT NULL UNIQUE,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
`

export type Row = Record<string, number | string | null>
export type Params = (number | string | null)[]

export class Store {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  all(sql: string, params: Params = []): Row[] {
    const statement = this.db.prepare(sql)
    try {
      statement.bind(params)
      const rows: Row[] = []
      while (statement.step()) rows.push(statement.getAsObject() as Row)
      return rows
    } finally {
      statement.free()
    }
  }

  get(sql: string, params: Params = []): Row | undefined {
    return this.all(sql, params)[0]
  }

  // The number of rows changed
  run(sql: string, params: Params = []): number {
    this.db.run(sql, params)
    return this.db.getRowsModified()
  }
}

// Demo data comes with well-known session tokens, so it is opt-in (SEED_DEMO_DATA=1) and
// refused outright in production
export function wantsDemoData(env: Record<string, string | undefined>): boolean {
  if (env.SEED_DEMO_DATA !== '1') return false
  if (env.NODE_ENV === 'production') throw new Error('SEED_DEMO_DATA must not be set in production')
  return true
}

export async function openDatabase({ seeded = false } = {}): Promise<Store> {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  // SQLite ignores REFERENCES unless this is on, for every connection
  db.run('PRAGMA foreign_keys = ON')
  db.run(SCHEMA)
  if (seeded) seed(db)
  return new Store(db)
}

function seed(db: Database) {
  db.run(`
    INSERT INTO orgs VALUES (1, 'Acme'), (2, 'Globex');
    INSERT INTO users VALUES
      (1, 1, 'alice@acme.test', 'admin'),
      (2, 1, 'bob@acme.test', 'member'),
      (3, 2, 'gina@globex.test', 'admin');
    INSERT INTO customers VALUES
      (1, 1, 'Initech', 'billing@initech.test'),
      (2, 1, 'Hooli', 'ap@hooli.test'),
      (3, 2, 'Umbrella', 'finance@umbrella.test');
    INSERT INTO invoices VALUES
      (1, 1, 1, 'ACME-0001', 120000, 'open', '2026-12-01', 'Agreed 10% off next order'),
      (2, 1, 2, 'ACME-0002', 45500, 'paid', '2026-11-15', ''),
      (3, 1, 1, 'ACME-0003', 9900, 'open', '2026-12-20', 'Chase before the 15th'),
      (4, 2, 3, 'GLOBEX-0001', 310000, 'open', '2026-12-05', 'Credit risk: ask for prepayment');
  `)
  // Demo sessions never expire, so the well-known tokens keep working in development
  const demoSessions: [string, number][] = [['alice-session', 1], ['bob-session', 2], ['gina-session', 3]]
  for (const [token, userId] of demoSessions) {
    db.run('INSERT INTO sessions VALUES (?, ?, ?, ?)', [
      hashToken(token),
      userId,
      '2026-01-01T00:00:00.000Z',
      '9999-12-31T00:00:00.000Z'
    ])
  }
}
