#!/usr/bin/env node
// Runs the EDGEdb API. Settings come from the environment (docs/api.md); on a PC they can sit in a .env file in the
// folder it starts from (git ignores it), or the file EDGEDB_ENV_FILE names. Settings already set win over the file.
//
//   EDGEDB_DATABASE_URL=postgresql://... node api/bin/edgedb-api.mjs
import { existsSync } from 'node:fs';
import { createApp, loadConfig, openDb } from '../dist/index.js';

const envFile = process.env.EDGEDB_ENV_FILE ?? '.env';
if (existsSync(envFile)) {
  const before = { ...process.env };
  process.loadEnvFile(envFile);
  Object.assign(process.env, before);
}

const config = loadConfig();
const db = openDb(config);
try {
  await db.query('SELECT 1');
} catch (err) {
  console.error(`EDGEdb could not reach its database: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
const server = createApp({ config, db }).listen(config.port, config.host, () => {
  console.log(`EDGEdb API on http://${config.host}:${config.port}`);
  console.log(`SQL console: ${config.sql}. Deep document search: ${config.deepSearch}. ${config.ratePerMinute} questions a minute each.`);
  if (config.trustGate) console.log('Trusting the sign-in gate\'s X-EDGEdb-User and X-EDGEdb-Admin headers.');
  if (config.localAdmin) console.log('Every request counts as an admin\'s (EDGEDB_LOCAL_ADMIN=1): for this PC only.');
});
const stop = (signal) => {
  console.log(`${signal}: closing`);
  server.close(() => db.end().then(() => process.exit(0), () => process.exit(1)));
};
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));
