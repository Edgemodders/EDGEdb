// EDGEdb's API, as a library: the bin starts it; the tests start it on a free port.

export { createApp, type AppDeps } from './app.js';
export { loadConfig, type Config, type Switch } from './config.js';
export { openDb, type Db } from './db.js';
export { Gate, HttpError, MAX_LIMIT, MAX_OFFSET, RateLimit, whoIs } from './http.js';
export { CORE_TABLES, fileName, MAX_VALUE, trimRow } from './routes/tables.js';
export { contains, everyWord, likeEscape, MAX_TERM, MAX_WORDS, normSql, splitWords } from './text.js';
