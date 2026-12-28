// The database connection. Every session is read-only and every query times out, whatever the login may do: the
// login should only be able to SELECT (docs/design.md, "The server"), and these settings hold even if it can more.

import pg from 'pg';
import type { Config } from './config.js';

export type Db = pg.Pool;

export function openDb(config: Config): Db {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: config.poolMax,
    application_name: 'edgedb-api',
    statement_timeout: config.statementTimeoutMs,
    // Read-only sessions, whatever the login: a write fails at once.
    options: '-c default_transaction_read_only=on',
  });
  pool.on('error', (err) => console.error(`EDGEdb database: ${err.message}`));
  return pool;
}

/** Rows of one query. */
export async function rows<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}

/**
 * Rows of one long query, with its own time limit in a read-only transaction: only for answers the API works out
 * ahead and caches (the whole-database graph map takes about 15 s), never for a visitor's own question.
 */
export async function longRows<T = Record<string, unknown>>(db: Db, timeoutMs: number, sql: string, params: unknown[] = []): Promise<T[]> {
  const client = await db.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(`SET LOCAL statement_timeout = ${Math.max(1000, Math.floor(timeoutMs))}`);
    const r = await client.query(sql, params);
    await client.query('COMMIT');
    return r.rows as T[];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
