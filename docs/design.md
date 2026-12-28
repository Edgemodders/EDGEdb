---
title: Design
---

# EDGEdb design

**Draft 0.2, 2026-12-24.** Sections are marked **Decided** (the owner said so) or **Proposed** (to agree). DB1, the API, is built: [the API](api.html).

## What EDGEdb is

EDGEdb is a read-only database of the shipped Cyberpunk 2077 game files, for stock 2.5 and 2.51. For each file it records the stored copies, which files reference which (both ways), names, TweakDB records, materials, scenes, world sectors and quest resources. It also records the evidence for references that point at files the game does not ship. Every answer describes files on disk; nothing claims what the running game does.

It starts from a team member's working project, [jjsr420/EDGEdb](https://github.com/jjsr420/EDGEdb): a Python indexer, a Node API over PostgreSQL with a browser explorer, a graph and a heatmap, an MCP server, and a small VS Code extension. This repository rebuilds it under Edgemodders, as two parts.

| Part | Runs on | What it does |
|---|---|---|
| **The API** | The edgemods.ai server | Answers read-only questions about the game files, behind the EDGEmods sign-in |
| **The extension** | VS Code and EDGEkit | Searches the database, shows a file's details in plain words, and draws the graph and heatmap in editor tabs; an MCP server for assistants |

The database itself is not in this repository and never will be. It is built from a game installation and loaded into the server's PostgreSQL by the database admin.

## Decided (the owner, 2026-12-24)

| Question | Decision |
|---|---|
| Where it lives | A new repository, `Edgemodders/EDGEdb` (this one), with the usual scaffolding. The original stays the team member's |
| Licence | MIT. The original carries MIT since 2026-12-24 (jjsr420/EDGEdb b87011f), so its code can be reused here; a file that takes code from it keeps its copyright line ("Copyright (c) 2026 jjsr420") in `NOTICE` |
| Access | The API sits behind a user login: the EDGEmods sign-in |
| Signing in from VS Code | The EDGEmods extension lends EDGEdb a narrow pass, with VS Code's own consent prompt (below). This changes EDGEmods' R4a choice, which gave other extensions no token |
| The server | PostgreSQL on the edgemods.ai server; the API on its own port. The database is about 30 GB. A larger machine is coming (2026-12-24) |
| Publishing the game data | The question goes into the owner's request to CD Projekt RED. Until then the site stays private while it is built and tested; the specifics go to CD Projekt RED when it is time (the owner, 2026-12-24, with the go for DB1). **2026-12-26, the owner:** the database, the API and the visualizations go on EDGEmods, private to the owner and the database admin, so CD Projekt RED can see exactly what we do when the owner forwards it; a sign-in for them comes when it is time. A precedent the owner noted: the REDmodding community's sound site, https://sounddb.redmodding.org/, serves information read from the game's sound files |
| The name | EDGEdb ("EDGEdb for Cyberpunk 2077" where it needs telling apart from the former EdgeDB, now Gel) |
| Which game build | **Only stock 2.51 going forward** (the owner, 2026-12-26: "We only care about the 2.51 database going forward"). A rebuild needs only a 2.51 install (the dev PC's matches all 60 files of the 2.51 profile), not 2.5_RedModFix. The admin's dump holds both builds: in the core tables about half the rows are 2.5's (`edb_edges` 5,044,207 of 10,089,822), and 69 tables say their build in a `catalog` column; the largest structure tables (`s_tails.pages`, `s_world_visible.node`, `s_p4_records.directory`) have no such column, and the per-build tables `edb_stock25_*` stand beside `edb_stock251_*`. How to load 2.51 only is for DB3, after working out how each structure schema marks its build |

## The server (Proposed)

What is there already (the server session's check, 2026-12-24):

| Thing | State |
|---|---|
| PostgreSQL | 18.4, running, on 127.0.0.1:5432; database `edgedb`, owned by the login `edge`, empty so far |
| Loading | The database admin loads it through the login `dbadmin`, over TLS, from an allow-listed address |
| Backups | A nightly `pg_dump` to `s3://edgemodders/postgres/edgedb/`, with a monthly restore test |
| Machine | A t2.medium (2 vCPU, 4 GB, no swap) for now; 283 GB free disk |
| Port | 8801 is free for the API (TheLostRealms uses 8787 and 8790 to 8794, EDGEmods 8800) |

Proposed for the API:

| Part | Proposal |
|---|---|
| Its service | Its own user, systemd unit and settings file (not EDGEmods'), on `127.0.0.1:8801`, behind nginx |
| Its database login | A login that may only read the EDGEdb tables (`SELECT`), not `edge`, which owns them: a bug in the API cannot change the data |
| Hardening | Raw SQL for admins only; a limit on request size; per-user rate limits; no internal error text to visitors; no local file paths in answers; no texture preview (it needs the game) |
| Memory | A swap file as a safety net until the larger machine; then measure |

## Signing in (Decided in outline; built in DB2, below)

One sign-in for the website, the EDGEmods extension and EDGEdb.

| Where | How |
|---|---|
| A browser | nginx asks EDGEmods whether the person is signed in (`auth_request`) before passing anything to EDGEdb. Someone signed in on edgemods.ai can use EDGEdb at once |
| VS Code | The EDGEdb extension asks VS Code for an EDGEmods session for EDGEdb. VS Code asks the player once ("EDGEdb wants to sign in using EDGEmods"). The EDGEmods extension then gives it an EDGEdb-only pass: a short-lived key from edgemods.ai, valid about 15 minutes and only for EDGEdb, renewed automatically. A leaked pass cannot touch the person's EDGEmods account |
| Without the EDGEmods extension | EDGEdb says so and offers to install it. EDGEkit carries both |

EDGEmods gains a small endpoint that issues the pass and one that answers nginx's check; its extension's Accounts-menu session gains the pass when EDGEdb asks. EDGEdb holds no accounts and no passwords.

## The extension (Proposed)

A rebuilt **EDGEdb** extension under Edgemodders, following the rules every EDGE tool follows:

- **Search and Filter** in its side bar view (the owner's rule, 2026-12-20), with **one Clear button**, the `clear-all` icon, directly right of the funnel (2026-12-23).
- The HUD look and EDGEfx's button states; editor pictures in the REDnode HUD theme.
- A file's details in plain words, raw values one click away: no raw JSON.
- The graph and heatmap in editor tabs, reusing the web pages' drawing, instead of opening the browser.
- An MCP server with the same read-only questions, as every EDGE feature ships in the UI and for assistants.

## DB1 built (2026-12-24)

The owner: "You can start DB1". Written new in TypeScript, not copied: the original carried no licence then (MIT came later the same day), so it was read only for its database layout and its answers. Details in [the API](api.html).

| Part | Where |
|---|---|
| The service | `api/src/app.ts` (Express 5.2.1), `api/bin/edgedb-api.mjs`, settings in `api/src/config.ts` |
| The routes | `api/src/routes/`: `core.ts` (catalogs, names, references, copies, explanations), `studies.ts` (scenes, quests, sectors), `search.ts` (the search and a key's dossier), `tables.ts` (structures, the table browser, the SQL console) |
| Words | `api/src/text.ts`: one way of splitting and matching words for every route |
| Hardening | `api/src/http.ts` (who is asking, paging, the rate limit, the heavy-query gate, errors), `api/src/db.ts` (read-only sessions, timeouts) |
| The layout it reads | `api/sql/schema.sql` |
| Tests | `api/test/`: 36 tests against a made-up sample (`fixture.sql`), through a read-only login, in Docker on a PC and as a service on GitHub |

Settled while building:

| Point | Settled |
|---|---|
| Answers | The original's routes and JSON, so its explorer and extension work against it; a failing search section says `unavailable` instead of the database's error |
| Who is asking | Until DB2, by address; behind the gate, by the person nginx names. Admin rights only from the gate, or on a PC with `EDGEDB_LOCAL_ADMIN` |
| The SQL console and the deep document search | Admins only by default |
| Left for later | The graph, `/api/path` and the heatmap, and the explorer's pages (both built 2026-12-28, "The pages on the site", below); the texture preview, never on the server |

## DB2 built (2026-12-24)

The owner: "Please continue with GD3". EDGEdb lives at `https://edgemods.ai/edgedb/`, inside edgemods.ai's own nginx site, so a browser's EDGEmods session cookie rides along. EDGEmods' half is in its `docs/design.md`, "EDGEdb's sign-in".

| Part | Built |
|---|---|
| nginx | `deploy/nginx/edgedb.locations.conf`, included in edgemods.ai's server block: `auth_request` to EDGEmods' `GET /api/v1/edgedb/check`, then `/edgedb/…` to `127.0.0.1:8801/…` with nginx's own `X-EDGEdb-User` and `X-EDGEdb-Admin` (a client's copies are replaced), without the cookie or the pass. 401 and 403 answer in JSON, the 401 with where to sign in. The check location is internal |
| The API | With `EDGEDB_TRUST_GATE=1` it refuses any request without a valid user header (401), so reaching port 8801 some other way gets nothing; `/health` stays open for the server's own checks |
| Who | EDGEmods decides (`EDGEMODS_EDGEDB_ACCESS`): admins only while the site is private, then everyone signed in |
| VS Code | The EDGEdb extension (DB4) asks `vscode.authentication.getSession('edgemods', ['edgedb'])`; VS Code asks the player once; the EDGEmods extension answers with a 15-minute EDGEdb-only pass as the session's `accessToken`, sent as `Authorization: Bearer edb_…`. Ask VS Code again before each call, or when a call answers 401: the pass is kept and replaced 5 minutes before it ends |
| Tests | `api/test/gate.test.mjs` runs the snippet in a real nginx (Docker, `nginx:stable-alpine`) in front of the real API, with a stand-in for EDGEmods' check: 8 tests (nobody, a pass, a cookie, the SQL console for an admin and not a player claiming to be one, claimed headers alone, a refusal, the check from outside). Plus the API's own gate test. On 2026-12-24 a scripted run also put EDGEmods' real code (with a stand-in Auth0) behind the same nginx: a real pass worked, a player, an expired pass and EDGEmods' own token were refused |
| Not yet | VS Code's prompt is tried with the EDGEdb extension (DB4). On the server it waits for DB3 and the owner's yes |

## DB1 on the real database (2026-12-26)

The database admin sent a `pg_dump` of the whole database (made 2026-12-24 with pg_dump 18.3, `--no-owner --no-privileges`, 12 GB, with a README of counts). It is a copy of the finished database, not the scripts that make it: rebuilding from a game install still needs the run order and the rest of the list given to the team member. The owner: "Yes, let's set it up", and not on C:.

| Step | What happened |
|---|---|
| The archive | Its SHA-256 matches the admin's README; its log has no errors; it holds all 639 tables' data, and every table and schema the API reads |
| The copy | Restored on the dev PC into a throwaway `postgres:18` container (`edgedb-real`, port 5544, its volume in Docker's disk on J:), the archive mounted read-only: 8 minutes with 8 workers, exit 0. Every count in the admin's README matches: 639 tables, 503 indexes, 0 views, 74 schemas, and the six spot-check row counts (`edb_edges` 10,089,822). 49 GB. A read-only login for the API, like the server's |
| Every route | 40 calls, none failed; the SQL console refused a write. Most answers in 2 to 60 ms |
| Slow at first | The search box 0.5 to 1.1 s warm (4.6 s cold); words under 3 letters 3.4 s; the overview's counts 2.8 s; a first page of `edb_edges` 2 to 5 s cold, 0.4 s warm (the disk, not the code); the table browser's search over every text column of `edb_edges` 7.5 s |
| Fixed | Trigram indexes on the 16 name and path columns the search reads (`api/sql/search-indexes.sql`, added after a load: about 40 s and 860 MB): searches 0.1 to 0.3 s, names under 0.1 s. The search box asks for one word of 3 letters or more (shorter words still narrow it). The overview's counts are worked out when the API starts and refreshed in the background |
| Left as it is | The table browser's search over every text column of a 10-million-row table (7.5 s, under the 10 s limit here; it may answer "took too long" on the server, where a column filter is the way); a deep page of names for a single letter (2.3 s) |
| For DB3 | The server needs PostgreSQL's contrib package for `pg_trgm`, and runs `search-indexes.sql` after the load. A load there takes the same `pg_restore` (the server's 18.4 reads an 18.3 archive) |

## The cleaned edition, recovery-v1 (2026-12-27)

On 2026-12-26 the team member published their database as releases of their repository, with the scripts' run order and notes (`docs/FULL_DATABASE.md`, `RUN_ORDER.md` in a study pack sent to the owner). Their **recovery-v1** release is the current edition their explorer uses, cleaned of personal details (they are fixing a few more): 347 tables, 129,942,874 rows, both builds. The owner: "go ahead and load the database".

| Step | What happened |
|---|---|
| Download | `EDGEdb-complete.pgarchive`, 6,849,755,528 bytes in 26 parts, with their downloader (`tools/download_database.py --backup`) into `E:\Modding\EDGEdb-data\recovery-v1`: every part and the whole matched the release's SHA-256 values (`35b99d67…`), in 2.5 minutes |
| Load | Into `edgedb_recovery` beside the first copy in the dev PC's container, with their settings (`pg_restore --no-owner --no-privileges --single-transaction --exit-on-error`): 5 minutes, exit 0. (A first try was cut off when the PC stopped; one transaction, so nothing half-loaded stayed) |
| Check | Every one of the 347 tables and its row count matches their inventory (`pg/reference-tables.json`): 129,942,874 rows. 25 GB, against 49 GB for the December 24 dump |
| The API | Every table it reads is there. The same 40 calls: none failed, the same speeds with `search-indexes.sql` (searches 0.1 to 0.3 s); only the table browser's search over all of `edb_edges` stays slow (7.9 s) |
| For the server | This edition, not the December 24 dump: no personal details, the current layout, half the size. The server can download it from the release itself, so nothing needs uploading |

## The pages on the site (built 2026-12-28)

For the owner's goal of 2026-12-26 (the database, the API and the visualizations on EDGEmods, so CD Projekt RED can see what we do), the team member's own pages are served by the API, at `https://edgemods.ai/edgedb/` behind the sign-in. Their code is MIT (`NOTICE`). The owner's yes for the server, 2026-12-28: "Yes. Let me know when the database and service are ready and I should be able to access it from the website somehow as well."

| Point | Settled |
|---|---|
| Which pages | Theirs as they are: the explorer, the graph, the heatmap, the console and their docs, in `web/`, copied by `tools/sync-web.mjs` from their `pg/`. Not rewritten: they show what the team member built, and a copy follows their changes |
| What the copy changes | Addresses made relative (they work under `/edgedb/`), inline scripts moved into files (so the policy can forbid inline scripts), Google Fonts links dropped (no outside calls; the pages carry their fonts inline) |
| The graph answers | Ported to `api/src/routes/graph.ts` with the API's rules (read-only, the heavy gate, caps, generic errors). The map and a family take seconds over 10 million references, so they are cached 15 minutes, refreshed in the background, with a 2-minute limit of their own; the map is ready when the API starts. On the dev PC with recovery-v1: the map 9.3 s once, then 3 ms; a family 5.4 s once; a file 15 ms; a neighbourhood 20 to 40 ms; a path 3 to 9 ms; the heatmap 23 ms |
| Fixed from the original | `/api/path`'s `reverse` paths were the forward ones again, backwards: now from `to` back to `from`, each path once. A neighbourhood listed a reference met on two steps twice: now once |
| Reaching it | Signed in on edgemods.ai, the account menu's **EDGEdb** link (EDGEmods f15c0f5) opens `/edgedb/`, for admins and anyone in `EDGEMODS_EDGEDB_USERS` |
| The texture preview | Left out: it needs the game's files, which the server never has |

## Slices (Proposed)

| Slice | What | Its test |
|---|---|---|
| DB1 | The API rebuilt and hardened, in TypeScript, running on a PC against a small sample of the data | Automated tests against a sample database |
| DB2 | The sign-in gate through EDGEmods (EDGEmods' side too) | Automated, then signing in from a browser and from VS Code |
| DB3 | On the server: the service, its read-only login and settings file, nginx | The server session's checks |
| DB4 | The extension, with Search and Filter | Automated, then a scripted run in a scratch profile |
| DB5 | The graph and heatmap in VS Code, and the MCP tools | Automated, then a look |

## Open

| Question | Whose |
|---|---|
| What the public may see once the site opens: everything, or reference data (names, links between files) with decoded content for admins only. Not urgent: the site stays private while it is built and tested (the owner, 2026-12-24) | The owner, with CD Projekt RED |
| The database's schema, kept in step between the admin's loader and the API | The database admin, with this repository |
