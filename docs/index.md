---
title: EDGEdb
---

# EDGEdb

A read-only database of the shipped Cyberpunk 2077 game files: every stored file, which files reference which, names, TweakDB records, materials, scenes, world sectors and quests, for stock 2.5 and 2.51. Two parts: an **API** on the edgemods.ai server, behind the EDGEmods sign-in, and an **extension** for VS Code and EDGEkit.

**Status: DB1 done, 2026-12-24.** The API runs on a PC against sample data; nothing is on the server yet. Start with the [design](design.html).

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
| DB2 | The sign-in gate through EDGEmods | Planned |
| DB3 | On the server: service, read-only login, nginx | Planned |
| DB4 | The extension, with Search and Filter | Planned |
| DB5 | The graph and heatmap in VS Code, and the MCP tools | Planned |
