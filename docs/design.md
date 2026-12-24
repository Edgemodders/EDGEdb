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
| Publishing the game data | The question goes into the owner's request to CD Projekt RED. Until then the site stays private while it is built and tested; the specifics go to CD Projekt RED when it is time (the owner, 2026-12-24, with the go for DB1) |
| The name | EDGEdb ("EDGEdb for Cyberpunk 2077" where it needs telling apart from the former EdgeDB, now Gel) |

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

## Signing in (Decided in outline, details Proposed)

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
| Left for later | The graph, `/api/path` and the heatmap (DB5); the explorer's pages (with the extension's views); the texture preview, never on the server |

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
