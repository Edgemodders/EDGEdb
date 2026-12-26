---
title: API
---

# The EDGEdb API

`api/`: a read-only JSON API over EDGEdb's PostgreSQL database, built in slice DB1 (2026-12-24). Every question is a `GET`; the SQL console alone is a `POST`. It answers with the same routes and the same JSON as the original API (`jjsr420/EDGEdb`, `pg/api.mjs`), so the original's explorer and extension can point at it. The differences are in "Hardened", below.

The database layout it reads is [`api/sql/schema.sql`](https://github.com/Edgemodders/EDGEdb/blob/main/api/sql/schema.sql): the shape the database admin's loader and this API agree on.

## Settings

All from the environment: on the server, its own settings file (not EDGEmods'); on a PC, a `.env` file in the folder it starts from, which git ignores.

| Setting | Default | What it does |
|---|---|---|
| `EDGEDB_DATABASE_URL` | required | `postgresql://user:password@host:port/database`. A login that may only `SELECT` the EDGEdb tables |
| `EDGEDB_HOST`, `EDGEDB_PORT` | `127.0.0.1`, `8801` | Where it listens: behind nginx on the server |
| `EDGEDB_STATEMENT_TIMEOUT_MS` | `10000` | Every query stops after this long, and the visitor reads "That question took too long" |
| `EDGEDB_POOL` | `6` | Database connections at most |
| `EDGEDB_RATE_PER_MINUTE` | `120` | Questions a minute per person (per address until the sign-in gate), then 429 with `Retry-After: 60` |
| `EDGEDB_HEAVY_CONCURRENCY` | `3` | Searches and table word-searches running at once; the next 50 wait, then 503 |
| `EDGEDB_SQL` | `admin` | The SQL console: `off`, `admin` or `on` |
| `EDGEDB_DEEP_SEARCH` | `admin` | Searching the planning documents' bodies (about 500 MB): `off`, `admin` or `on` |
| `EDGEDB_TRUST_GATE` | off | `1`: trust nginx's `X-EDGEdb-User` and `X-EDGEdb-Admin`, set after its sign-in check (`deploy/nginx/edgedb.locations.conf`), and refuse every request without the user header (401) except `/health`. Only behind that nginx |
| `EDGEDB_LOCAL_ADMIN` | off | `1`: every request counts as an admin's. For a PC only; it refuses to start unless listening on 127.0.0.1 |

## Signing in

On the server, EDGEdb answers at `https://edgemods.ai/edgedb/` (so `/edgedb/api/names` is `/api/names` below), only for someone signed in to EDGEmods: a browser with its EDGEmods session, or a tool with an EDGEdb pass in `Authorization: Bearer edb_…`. In VS Code, ask for the pass with `vscode.authentication.getSession('edgemods', ['edgedb'], { createIfNone: true })`; the EDGEmods extension answers, after VS Code asks the player once. A pass lasts 15 minutes: ask VS Code again before calling, and on a 401.

| Answer | Means |
|---|---|
| 401 `{ "error": …, "signIn": "/signin?return=/edgedb/" }` | Not signed in, or the pass ended |
| 403 `{ "error": … }` | Signed in, but EDGEdb is not open to this account (admins only while the site is private) |

## Routes

`catalog` defaults to `stock251`; `limit` and `offset` page (at most 500 rows, offset at most 50,000). Word filters split on spaces, underscores, hyphens and camelCase; every word must appear; the whole phrase ranks first.

| Route | Answers |
|---|---|
| `GET /health` | `{ ok, catalogs }` (outside the rate limit) |
| `GET /api/catalogs`, `/api/stats`, `/api/sources` | The catalogs; row counts per table (cached 5 minutes); the archives read |
| `GET /api/names?like=&key=` | Names of keys |
| `GET /api/edges?src=&dst=` | References out of `src` or into `dst` |
| `GET /api/providers?key=`, `/api/inspections?key=&status=` | Stored copies; what the reader found |
| `GET /api/classifications?q=&review=&kind=&data_type=`, `/api/classifications/<key>` | Explanations of gaps, and one in full |
| `GET /api/scenes?k=&path=`, `/api/scenes/key/<k>` | Scenes; one with its callers |
| `GET /api/quests/resources?k=`, `/api/quests/target/<key>` | Quest phases; the quest nodes that target a key |
| `GET /api/world/sectors?k=`, `/api/world/sector/<k>` | World sectors; one with its descriptors and up to 200 variants |
| `GET /api/search?q=&per=&deep=` | Every section at once: names, records, labels, scripts, materials, classifications, scenes, world_sectors, quest_resources, documents. `q` needs one word of 3 letters or more (400 otherwise); shorter words narrow its hits. Fast with `api/sql/search-indexes.sql` loaded |
| `GET /api/key/<key>` | Everything about one key: the blocks that have rows |
| `GET /api/structures`, `/api/structures/<schema>`, `/api/structures/<schema>/<table>` | The imported structure tables, and a page of one |
| `GET /api/tables`, `/api/table/<schema>/<table>` | Every table a visitor may page through: the core `edb_*` tables and the `s_*` structures |
| `POST /api/sql` | `{ "sql": "SELECT ...", "limit": 200 }`: one read-only `SELECT` or `WITH`, at most 2,000 rows |

A table page takes `eq_<col>=`, `ne_`, `lt_`, `gt_`, `lte_`, `gte_`, `like_<col>=` (every word), `q=` (every word in any text column), `order=<col>&dir=desc` and `cols=a,b`.

Not in DB1: the whole-database graph, `/api/path` and the heatmap (they come with the visualisations, DB5), the explorer's web pages, and the texture preview (it needs the game's files, which the server never has).

## Hardened (the differences from the original)

| Where | The original | Here |
|---|---|---|
| The database session | As the login allows | Read-only for every session (`default_transaction_read_only`), and a timeout on every query, whatever the login may do |
| The SQL console | Anyone who reaches it | Admins only by default; a read-only transaction; the query runs as a subquery, so its row limit holds and a write inside a `WITH` cannot run |
| Errors | The database's message to the visitor | "Something went wrong." with an id; the details only in the log. A slow question: "That question took too long." |
| A search section that fails | The database's error text | `unavailable: true`; the other sections still answer |
| Request size | Unlimited | 16 KB for the SQL console; every other route takes no body |
| How often | Unlimited | A rate limit per person, and at most a few heavy queries at once |
| Paging | Any offset | Offset at most 50,000: past that, narrow the question |
| Local paths | The loader's file paths in `/api/tables` and `/api/structures` | The file name only |
| Long values | Whole (a planning document can be megabytes) | Cut at 20,000 characters, and marked |
| Methods | Any | `GET`, and `POST` for the SQL console only |
| Headers | None | `no-store`, `nosniff`, no referrer, a `default-src 'none'` CSP |

## Run it on a PC

```bash
npm ci
npm run build -w api
EDGEDB_DATABASE_URL=postgresql://reader:password@127.0.0.1:5432/edgedb node api/bin/edgedb-api.mjs
```

It prints `EDGEdb API on http://127.0.0.1:8801` and what the SQL console and the deep search allow.

## Tests

`npm test -w api` builds the API and runs its tests against a fresh sample database: the layout in `api/sql/schema.sql` and the made-up rows in `api/test/fixture.sql`, read through a login that may only `SELECT`, as on the server. It uses the PostgreSQL that `EDGEDB_TEST_ADMIN_URL` names, or else starts a throwaway `postgres:18` container in Docker and removes it afterwards. On GitHub, `.github/workflows/test.yml` runs them against a PostgreSQL 18 service. Without either, the database tests skip.
