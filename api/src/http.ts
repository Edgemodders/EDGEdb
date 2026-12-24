// What every route shares: who is asking, paging, errors that tell a visitor nothing internal, the rate limit, and
// the queue for heavy queries.

import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Config, Switch } from './config.js';

/** An answer for the visitor: its status and plain message are safe to show. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export interface Who {
  /** The signed-in person (from nginx's sign-in check), if any. */
  user?: string;
  admin: boolean;
  /** What the rate limit counts by: the person, or the address before the sign-in gate exists. */
  key: string;
}

const USER = /^[A-Za-z0-9_.:@|-]{1,128}$/;

/** Who is asking. The X-EDGEdb-* headers count only when nginx sets them (trustGate), after its sign-in check. */
export function whoIs(req: Request, config: Config): Who {
  if (config.localAdmin) return { user: 'local', admin: true, key: 'local' };
  if (config.trustGate) {
    const user = req.get('x-edgedb-user') ?? '';
    if (USER.test(user)) return { user, admin: req.get('x-edgedb-admin') === '1', key: `u:${user}` };
  }
  return { admin: false, key: `a:${req.socket.remoteAddress ?? 'unknown'}` };
}

/** Whether a switched feature is open to this person. */
export function allowed(s: Switch, who: Who): boolean {
  return s === 'on' || (s === 'admin' && who.admin);
}

export const MAX_LIMIT = 500;
/** Deep pages of a 10-million-row table are expensive; past this, narrow the question instead. */
export const MAX_OFFSET = 50_000;

/** A request's query, as Express parses it. */
export type Query = Record<string, unknown>;

export function paging(q: Query, def = 50): { limit: number; offset: number } {
  const n = (v: unknown, d: number) => {
    const x = Number(typeof v === 'string' ? v : NaN);
    return Number.isFinite(x) ? Math.floor(x) : d;
  };
  let limit = n(q.limit, def);
  let offset = n(q.offset, 0);
  if (limit < 1) limit = def;
  if (offset < 0) offset = 0;
  if (offset > MAX_OFFSET) throw new HttpError(400, `offset is at most ${MAX_OFFSET}: narrow the question instead`);
  return { limit: Math.min(limit, MAX_LIMIT), offset };
}

/** One query parameter as a string (the first, if repeated), or the default. */
export function str(q: Query, name: string, def = ''): string {
  const v = q[name];
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === 'string' ? s : def;
}

/** A per-person limit on requests, counted in a sliding minute. Memory only: a restart forgets it. */
export class RateLimit {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly perMinute: number, private readonly now: () => number = Date.now) {}

  /** True when this request is still within the limit (and counts it). */
  take(key: string): boolean {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < 60_000);
    if (recent.length >= this.perMinute) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.sweep(t);
    return true;
  }

  private sweep(t: number): void {
    for (const [k, v] of this.hits) if (!v.some((x) => t - x < 60_000)) this.hits.delete(k);
  }
}

/** At most `max` heavy queries at once; the rest wait, up to `queue` of them, then get 503. */
export class Gate {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly max: number, private readonly queue = 50) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= this.max) {
      if (this.waiting.length >= this.queue) throw new HttpError(503, 'EDGEdb is busy. Try again in a moment.');
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.running++;
    try {
      return await work();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}

/** Wraps an async route so a thrown error reaches the error handler. */
export const route = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };

/**
 * The last handler: an HttpError's own words; a PostgreSQL timeout as a plain sentence; anything else as
 * "something went wrong" with an id that is also in the log. Never the error's text, a query or a path.
 */
export function errors(log: (line: string) => void = console.error) {
  return (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    if (res.headersSent) return;
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, ...err.extra });
      return;
    }
    const code = (err as { code?: string })?.code;
    if (code === '57014') {
      res.status(503).json({ error: 'That question took too long. Narrow it and try again.' });
      return;
    }
    if ((err as { type?: string })?.type === 'entity.too.large') {
      res.status(413).json({ error: 'The request is too large.' });
      return;
    }
    if ((err as { type?: string })?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'The request body is not valid JSON.' });
      return;
    }
    const id = randomBytes(6).toString('hex');
    log(`EDGEdb error ${id}: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
    res.status(500).json({ error: 'Something went wrong.', id });
  };
}

/** PostgreSQL's bigint and numeric arrive as strings; counts are numbers in the answers. */
export const num = (v: unknown): number => Number(v ?? 0);
