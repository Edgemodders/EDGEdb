// The EDGEdb API: read-only JSON over HTTP. docs/api.md describes the routes; docs/design.md the reasons.

import express from 'express';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { errors, Gate, HttpError, RateLimit, whoIs } from './http.js';
import { coreRoutes } from './routes/core.js';
import { graphRoutes } from './routes/graph.js';
import { searchRoutes } from './routes/search.js';
import { studyRoutes } from './routes/studies.js';
import { tableRoutes } from './routes/tables.js';
import { webDir, webRoutes } from './web.js';

export interface AppDeps {
  config: Config;
  db: Db;
  log?: (line: string) => void;
  /** The visualizations' folder; web/ beside api/ when left out. */
  webDir?: string;
  /** For tests: the clock the rate limit reads. */
  now?: () => number;
}

export function createApp(deps: AppDeps): express.Express {
  const { config, db, log = console.error, now } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.set('query parser', 'simple');

  app.use((_req, res, next) => {
    res.set({
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    });
    next();
  });

  // GET for every question, POST for the SQL console only.
  app.use((req, _res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || (req.method === 'POST' && req.path === '/api/sql')) return next();
    next(new HttpError(405, 'EDGEdb only answers questions: GET, and POST for the SQL console.'));
  });

  // Behind the sign-in gate (DB2), every question must come through it: a request without the gate's user header
  // reached the API some other way, and is refused. /health stays open for the server's own checks on 127.0.0.1.
  app.use((req, _res, next) => {
    if (!config.trustGate || req.path === '/health' || whoIs(req, config).user) return next();
    next(new HttpError(401, 'Sign in to EDGEmods to use EDGEdb.'));
  });

  // The visualizations' pages (src/web.ts), behind the same gate, before the rate limit: a page's own files are not
  // questions.
  webRoutes(app, webDir(deps.webDir));

  const limit = new RateLimit(config.ratePerMinute, now);
  app.use((req, res, next) => {
    if (req.path === '/health') return next();
    if (!limit.take(whoIs(req, config).key)) {
      res.set('retry-after', '60');
      return next(new HttpError(429, 'Too many questions in a minute. Wait a moment and try again.'));
    }
    next();
  });

  const heavy = new Gate(config.heavyConcurrency);
  const router = express.Router();
  coreRoutes(router, db);
  studyRoutes(router, db);
  searchRoutes(router, db, config, heavy, log);
  tableRoutes(router, db, config, heavy);
  graphRoutes(router, db, heavy, log);
  app.use(router);

  app.use((_req, _res, next) => next(new HttpError(404, 'No such route.')));
  app.use(errors(log));
  return app;
}
