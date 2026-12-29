import { sql } from 'drizzle-orm'
import { connection } from 'next/server'

import { getDb } from '@/lib/db'

// Smoke test: proves the server can reach the database. Returns no details on purpose;
// error messages can leak hostnames or credentials.
export async function GET() {
  // With Cache Components, Next.js may run a GET handler at build time to prerender it.
  // `connection()` says "wait for a real request", so the database is only touched at runtime.
  await connection()

  try {
    const db = await getDb()
    await db.execute(sql`select 1`)
    return Response.json({ ok: true })
  } catch (error) {
    console.error('Health check failed:', error)
    return Response.json({ ok: false }, { status: 503 })
  }
}
