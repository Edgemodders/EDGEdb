// EDGEdb API settings, all from the environment (the server's settings file, never git). docs/api.md lists them.

export type Switch = 'off' | 'admin' | 'on';

export interface Config {
  /** postgresql://user:password@host:port/db: a login that may only read the EDGEdb tables. */
  databaseUrl: string;
  host: string;
  port: number;
  /** Every query stops after this long (PostgreSQL's statement_timeout). */
  statementTimeoutMs: number;
  poolMax: number;
  /** POST /api/sql: one read-only SELECT. 'admin' (the default) lets only admins run it. */
  sql: Switch;
  /** Searching the bodies of the planning documents (about 500 MB of JSON): slow, so admins only by default. */
  deepSearch: Switch;
  /** Requests a minute per person (or per address before the sign-in gate exists). */
  ratePerMinute: number;
  /** Heavy queries (search, a table's text search) that may run at once; more wait their turn. */
  heavyConcurrency: number;
  /**
   * Trust who nginx says is asking (X-EDGEdb-User, X-EDGEdb-Admin), set only after its sign-in check (DB2). Off
   * unless the API listens on 127.0.0.1 behind that nginx.
   */
  trustGate: boolean;
  /** On a developer's PC only: treat every request as an admin's (to try /api/sql). */
  localAdmin: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.EDGEDB_DATABASE_URL ?? '';
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    throw new Error('EDGEDB_DATABASE_URL is not set (postgresql://user:password@host:port/database, a read-only login)');
  }
  const host = env.EDGEDB_HOST ?? '127.0.0.1';
  const localAdmin = env.EDGEDB_LOCAL_ADMIN === '1';
  if (localAdmin && host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('EDGEDB_LOCAL_ADMIN is for a PC only: it needs EDGEDB_HOST=127.0.0.1');
  }
  return {
    databaseUrl,
    host,
    port: int(env.EDGEDB_PORT, 8801, 1, 65535, 'EDGEDB_PORT'),
    statementTimeoutMs: int(env.EDGEDB_STATEMENT_TIMEOUT_MS, 10_000, 1000, 120_000, 'EDGEDB_STATEMENT_TIMEOUT_MS'),
    poolMax: int(env.EDGEDB_POOL, 6, 1, 20, 'EDGEDB_POOL'),
    sql: toggle(env.EDGEDB_SQL, 'admin', 'EDGEDB_SQL'),
    deepSearch: toggle(env.EDGEDB_DEEP_SEARCH, 'admin', 'EDGEDB_DEEP_SEARCH'),
    ratePerMinute: int(env.EDGEDB_RATE_PER_MINUTE, 120, 1, 100_000, 'EDGEDB_RATE_PER_MINUTE'),
    heavyConcurrency: int(env.EDGEDB_HEAVY_CONCURRENCY, 3, 1, 20, 'EDGEDB_HEAVY_CONCURRENCY'),
    trustGate: env.EDGEDB_TRUST_GATE === '1',
    localAdmin,
  };
}

function int(v: string | undefined, def: number, min: number, max: number, name: string): number {
  if (v === undefined || v === '') return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} is a whole number from ${min} to ${max}, not ${v}`);
  return n;
}

function toggle(v: string | undefined, def: Switch, name: string): Switch {
  if (v === undefined || v === '') return def;
  if (v === 'off' || v === 'admin' || v === 'on') return v;
  throw new Error(`${name} is off, admin or on, not ${v}`);
}
