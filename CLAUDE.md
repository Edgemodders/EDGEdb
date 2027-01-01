# EDGEdb: notes for Claude sessions

EDGEdb is a read-only database of the shipped Cyberpunk 2077 game files (stock 2.5 and 2.51): stored files, references both ways, names, TweakDB records, materials, scenes, world sectors and quests. Two parts: an **API** on the edgemods.ai server, behind the EDGEmods sign-in, and an **extension** for VS Code and EDGEkit. Read [docs/design.md](docs/design.md) first.

## Status and next step

- **Created 2026-12-24 by the EDGEmods session, with the owner's yes** ("Yes and set up the usual scaffolding"): README, MIT licence, this file, the docs site (HUD layout, Pages workflow), brand images (icon "DB", the activity bar icon: the brackets around a database). No code.
- **It rebuilds a team member's project**, [jjsr420/EDGEdb](https://github.com/jjsr420/EDGEdb), cloned read-only on the dev PC at `E:\Modding\Cyberpunk 2077\EDGEdb-original`. There: `pg/` (Node API over PostgreSQL, explorer, graph, heatmap, MCP server), `edgedb/` (Python indexer), `clients/edgedatabase/` (a small extension). **It carries the MIT licence since 2026-12-24** (b87011f, "Copyright (c) 2026 jjsr420"), so its code may be reused: put that copyright line and the MIT text in a top-level `NOTICE` the first time code is taken from it, and say which files. The owner allows running things from it when needed (2026-12-24). Pull it (`git merge --ff-only origin/main`) before reading.
- **Decided by the owner, 2026-12-24** (docs/design.md, "Decided"): the API behind the EDGEmods sign-in; PostgreSQL on the edgemods.ai server, the API on its own port (8801 is free), the database about 30 GB; the EDGEmods extension lends EDGEdb a narrow pass with VS Code's consent prompt; publishing the game data goes into the owner's request to CD Projekt RED.
- **The server**: PostgreSQL 18.4 is installed, with database `edgedb` (owner login `edge`), loaded by an outside database admin (login `dbadmin`); nightly dumps to `s3://edgemodders/postgres/edgedb/`. Server work goes through the "Lost Realms Server Monitor" session, as for EDGEmods. Nginx changes, new services and new settings files need the owner's yes on the server's side.
- **DB1 built 2026-12-24** (the owner: "You can start DB1"; the site with the database stays private for a while, so publishing questions wait): `api/` (TypeScript, Express 5.2.1, pg 8.23.1), the original's routes and answers, written new from its schema and behaviour, not copied. Read-only sessions, a statement timeout, the SQL console admin-only, generic errors, a rate limit, a heavy-query gate, capped paging. Identity from the gate's headers only with `EDGEDB_TRUST_GATE=1` (DB2). Tests: `npm test -w api` against a throwaway `postgres:18` in Docker (or `EDGEDB_TEST_ADMIN_URL`, as the CI does) with a made-up fixture, 36 tests. Docs: `docs/api.md`, design "DB1 built".
- **The owner, 2026-12-24:** "You can run things from their repo if you need to" (the original at `EDGEdb-original`).
- **DB2 built 2026-12-24** (the owner: "Please continue with GD3"): `deploy/nginx/edgedb.locations.conf` (EDGEdb at `edgemods.ai/edgedb/`, inside edgemods.ai's server block; `auth_request` to EDGEmods' `/api/v1/edgedb/check`); the API with `EDGEDB_TRUST_GATE=1` refuses requests without the gate's user header; `api/test/gate.test.mjs` runs the snippet in a real nginx (Docker) with a stand-in for EDGEmods. EDGEmods' half (the check, the `edb_` pass, the extension lending it for the scope `edgedb`, `EDGEMODS_EDGEDB_ACCESS` admins by default) is in EDGEmods, bc4c3ad. Docs: design "DB2 built", `docs/api.md` "Signing in".
- **Only stock 2.51 going forward (the owner, 2026-12-26):** a rebuild needs a 2.51 install only; the dump's 2.5 rows are for DB3 to leave out once each structure schema's way of marking its build is known (design, "Decided").
- **The real database on the dev PC (2026-12-26):** the admin's `pg_dump` (in the owner's Downloads, `archive_listing`, read only) restored into Docker container `edgedb-real` (port 5544, volume `edgedb-real` on J:, never C:; the owner: not on C:); every README count matches; the API tried against it, then sped up (`api/sql/search-indexes.sql`, the 3-letter search, counts at start). Design "DB1 on the real database". The dump is a copy, not the build scripts: rebuilding still waits on the team member's run order.
- **DB3 done 2027-01-01** (the owner's yes 2026-12-28, and again in the server session's chat): the server session ran `docs/install-database.md` Parts A to C on a server the owner first resized to an r7i.large (2 vCPU, 16 GB). recovery-v1 loaded in 9 min 50 s (347 tables, 26 GB, search indexes about 12 min), the service at e7324b7 on 127.0.0.1:8801, EDGEmods at 6ffe76c with `EDGEMODS_EDGEDB_ACCESS=admins` and the allow list, nginx's include; all checks passed, live at https://edgemods.ai/edgedb/ behind the sign-in. The nightly dump became weekly plus after each load (the owner's yes). Reload when the team member's fixed release is out.
- **After DB3 (2027-01-01):** the cold map took 26.5 s on the server, near nginx's 30 s; the API now works out the map and every family's view at start, and the nginx snippet waits 130 s. On the server only once the owner says so (a pull and restart, and nginx's file).
- **The pages on the site, built 2026-12-28** (design, "The pages on the site"): the team member's explorer, graph, heatmap, console and docs in `web/` (MIT, `NOTICE`; refresh with `node tools/sync-web.mjs <their checkout>` and read the diff), served by `api/src/web.ts` with their own CSP; the graph answers in `api/src/routes/graph.ts`. Tests: `api/test/graph-web.test.mjs`, and the pages through nginx in `gate.test.mjs`.
- **The start-up preparation live on the server 2027-01-01** (the owner's yes in the server session's chat): EDGEdb 0f78e32, nginx waits 130 s; the map and a family view answered in milliseconds 3 minutes after the restart.
- **DB4 built 2027-01-01** (the owner: "Yes, start DB4"; releases to the Marketplace and Open VSX, no Nexus page): `extension/` (`edgemodders.edgedb`, docs/extension.md): `src/core` free of VS Code (`api.ts`, `words.ts`, `view.ts`), the sign-in through EDGEmods' pass (`host.ts`), the side bar's Search and Filter by every tool's rules (`sidePanel.ts`, `media/side.js`), a file's tab (`filePanel.ts`, `media/file.js`), `.github/workflows/release.yml` (written, not run), `tools/release-notes.mjs`, `tools/release/readme-check.mjs` (REDnode's). Tests: `npm test -w extension` against the real API on the sample database (`api/test/with-postgres.mjs` now takes the test files). Hand tests in docs/testing.md: 1 for a script (a PC's own API), 2 the owner's (signed in on edgemods.ai).
- **Next:** DB4's hand tests; then DB5 (the web pages in tabs through the bridge, the MCP server), with the owner's go.

## The EDGE platform

EDGE is an AI-first modding platform for Cyberpunk 2077 (GitHub organisation Edgemodders). Each tool has its own repo and `CLAUDE.md`, checked out as siblings under `E:\Modding\Cyberpunk 2077\`. Read a sibling's notes before relying on it; another session may be working in it.

| Tool | What EDGEdb gets from it |
|---|---|
| EDGEmods | **Owns the sign-in.** Its server answers nginx's check for EDGEdb; its extension lends the EDGEdb pass. Changes there are the EDGEmods session's |
| EDGEkit | The editor that bundles the extensions; ask with a `request` issue when EDGEdb's extension is ready |
| EDGEweb | The dashboard and the wiki |
| REDbridge | WolvenKit's engine (GPL-3.0): only as a separate process, never linked |

**How the tools work together:** one tool owns each job and the others call it, through an exported extension API or MCP tools, never by importing each other's code. Each still works alone, with a fallback.

## Conventions

- Commit straight to `main` in small logical commits and push; agree the plan in chat first. Plain, short sentences; tables for facts; mark anything unverified as unverified.
- **Git identity:** per repo, `CyberbuildsAI` with the no-reply email (`340969962+CyberbuildsAI@users.noreply.github.com`), plus `credential.https://github.com.username CyberbuildsAI`. Never change the global identity. Push with `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 120 git push`.
- **Changelog:** `docs/changelog.md`, **Unreleased** on top, grouped **New**, **Changed**, **Fixed**, **Other**; a line with each change a player or modder would notice. The extension gets its own `CHANGELOG.md` in its folder when it exists.
- **README at each release:** the status line names the version; draw the status badge again (`tools/brand/badges.py`).
- **The wiki at each release:** this repo's session brings EDGEweb's pages about EDGEdb up to the released version, after the release, never ahead of it.
- **Never commit game files, the database, dumps, or data extracted from the game.** `.gitignore` keeps the usual ones out; check each commit anyway. Test data is synthetic or a tiny sample the owner agrees.
- **Untrusted input:** names and text in the database come from game files and, in places, from people. Escape everything the explorer or a webview draws.
- **Secrets** go in the server's settings file or GitHub's secrets, never in a chat, an issue, a commit or a log.
- **License boundary:** this repo is MIT. Talk to REDbridge (GPL-3.0) only as a separate process.
- **Do not change other EDGE repos from here**; needs go to them as `request` issues, or to their sessions.
- **The mission decides UI questions:** modding for everyone, especially non-coders. Plain words first, raw values one click away. Every feature ships in the UI and the MCP server together.
- **House style** is the HUD look; the REDnode HUD theme for any VS Code UI. **Editor pictures wear the REDnode HUD theme** (the owner, 2026-12-20; EDGEweb's `CLAUDE.md`).
- **Side bar views follow the Search and Filter rule** (the owner, 2026-12-20, with one Clear button, `clear-all`, directly right of the funnel, 2026-12-23; EDGEweb's `CLAUDE.md`).
- **Writing files on this PC:** with Write and Edit, not shell heredocs; files are LF (`.gitattributes`); read the diff before committing.
- **EDGEweb's requests** need no owner approval; do them within this file's other rules.

## Dashboard (EDGEweb)

EDGEdb's object in EDGEweb's `docs/assets/dashboard/status.js` (added by EDGEweb 2026-12-24, code **GD**, so the owner's refs GD1, GD2 do not clash with the slices DB1 to DB5) is kept by the session that works on EDGEdb, in a private worktree off EDGEweb's `origin/main`, pushed by rebase. Edit only EDGEdb's object, set `checkedBy`, and leave the fields EDGEweb's `refresh.py` writes. Update it with any change to EDGEdb's state: a slice built or done, a hand test added or run, something waited on or done, an owner item. Never mark a test passed that this repo's docs do not. Run EDGEweb's `python tools/dashboard/phases.py` before committing there.
