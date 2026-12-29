import 'server-only'

import { createDatabaseConnector } from '@aws-amplifygen3/db-js'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

type Db = NodePgDatabase

// In development, Next.js reloads modules on every change. Without this cache, each reload
// would open a brand-new connection pool and abandon the previous one without closing it. `globalThis` survives reloads.
const globalForDb = globalThis as unknown as { dbPromise?: Promise<Db> }

async function createDb(): Promise<Db> {
  // Reads AMPLIFY_BACKEND_URL (local stack) or AMPLIFY_BACKEND_BRANCH_ARN (deployed) by itself.
  const connector = createDatabaseConnector()
  const pool = new Pool(await connector.pgConfig())
  return drizzle(pool)
}

// Lazy: the pool is created on first use, not at import time, so `next build` never needs a database.
export function getDb(): Promise<Db> {
  globalForDb.dbPromise ??= createDb().catch((error: unknown) => {
    // Do not cache a failure: forget it so the next call tries again (for example, once a
    // sleeping database has woken up). Otherwise one failed attempt would break every request.
    globalForDb.dbPromise = undefined
    throw error
  })
  return globalForDb.dbPromise
}
