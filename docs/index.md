---
title: EDGEdb
---

# EDGEdb

A read-only database of the shipped Cyberpunk 2077 game files: every stored file, which files reference which, names, TweakDB records, materials, scenes, world sectors and quests, for stock 2.5 and 2.51. Two parts: an **API** on the edgemods.ai server, behind the EDGEmods sign-in, and an **extension** for VS Code and EDGEkit.

**Status: DB2 built, 2026-12-24.** The API runs on a PC against sample data, behind the EDGEmods sign-in in nginx; nothing is on the server yet. Start with the [design](design.html).

## Documents

| Page | What it is |
|---|---|
| [Design](design.html) | What EDGEdb is, the owner's decisions, the server, signing in, the extension, the slices |
| [API](api.html) | The API's settings, routes, what is hardened, how to run and test it |
| [Dev setup](dev-setup.html) | Tools on the dev PC, with versions |
| [Changelog](changelog.html) | What changed, per release |

## Roadmap

| Slice | What | Status |
|---|---|---|
| DB1 | The API, rebuilt and hardened, on a PC with sample data | Done 2026-12-24: its test, 36 automated tests against sample data, passes on the PC and on GitHub |
| DB2 | The sign-in gate through EDGEmods | Built 2026-12-24: automated tests pass (EDGEdb 45, with the snippet in a real nginx; EDGEmods 19 more); signing in from VS Code waits for the extension (DB4) |
| DB3 | On the server: service, read-only login, nginx | Done 2027-01-01 by the server session with the owner's yes: recovery-v1 loaded (347 tables, 26 GB), the service at e7324b7, EDGEmods at 6ffe76c, the nginx include; every check passed. Live at https://edgemods.ai/edgedb/ behind the sign-in (admins and EDGEdb's allow list). The server resized to 16 GB first |
| DB4 | The extension, with Search and Filter | Built 2027-01-01 (the owner's go that day): `extension/`, the sign-in through EDGEmods, Search and Filter, a file's tab, the release workflow written; 9 automated tests against the real API on the sample database, the webviews checked in headless Chrome. Hand tests 1 (a script) and 2 (the owner) not run ([Extension](extension.html), [Hand tests](testing.html)) |
| DB5 | The graph and heatmap in VS Code, and the MCP tools | Planned |
