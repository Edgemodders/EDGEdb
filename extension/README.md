# EDGEdb for VS Code

Look up Cyberpunk 2077's shipped game files without leaving VS Code. Search files, TweakDB records and labels, scenes, quest phases, world sectors and materials, then open any file to see what it is, what it uses and what uses it, in plain words.

> **Preview.** EDGEdb is open to anyone with an EDGEmods account while it is built and tested.

## What it does

- **Search** (the magnifier) asks EDGEdb across the game's files, TweakDB, scenes, quests and the world, and shows the results in groups.
- **Filter** (the funnel) narrows what the view shows, as you type.
- **A file's tab** says what the file is, where it is stored, why it is missing when it is, and lists what it uses and what uses it. Each one opens in its own tab. The raw values are one click away.

## Signing in

EDGEdb uses your EDGEmods account through the [EDGEmods extension](https://marketplace.visualstudio.com/items?itemName=edgemodders.edgemods): VS Code asks you once whether EDGEdb may use it. EDGEdb then gets a short-lived key that works only for EDGEdb, never your EDGEmods account. Nothing new to make, and no password in EDGEdb.

## Where the data comes from

EDGEdb is a read-only database of the game's shipped files for the 2.51 build, kept on edgemods.ai. Nothing large is downloaded to your PC; each lookup asks edgemods.ai.

## Settings

| Setting | What it does |
|---|---|
| `edgedb.url` | EDGEdb's address. Empty: the EDGEmods site's own, https://edgemods.ai/edgedb for most people |

## Part of EDGE

EDGEdb is one of the [EDGE](https://edgemodders.ai) tools for modding Cyberpunk 2077. MIT licensed. The database's pages are based on a team member's work, [jjsr420/EDGEdb](https://github.com/jjsr420/EDGEdb) (MIT).

Cyberpunk 2077 is a trademark of CD PROJEKT S.A. EDGE is a fan project, not affiliated with or endorsed by CD PROJEKT RED.
