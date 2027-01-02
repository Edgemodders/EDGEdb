<p align="center"><img src="docs/assets/brand/banner.png" alt="EDGEdb: every game file, record and link, and what calls what" width="100%"></p>

<p align="center">
<img src="docs/assets/brand/badges/status.svg" alt="status: early build">
<img src="docs/assets/brand/badges/game.svg" alt="game: Cyberpunk 2077">
<img src="docs/assets/brand/badges/builds.svg" alt="builds: 2.5 and 2.51">
<a href="LICENSE"><img src="docs/assets/brand/badges/license.svg" alt="license: MIT"></a>
<a href="https://edgemodders.github.io/EDGEdb/"><img src="docs/assets/brand/badges/docs.svg" alt="docs: read the docs"></a>
</p>

# EDGEdb

> **Status: early build, 2027-01-01.** Live on edgemods.ai at https://edgemods.ai/edgedb/ for anyone signed in to EDGEmods (since 2027-01-01), while it is built and tested: the 2.51 database, the API ([its page](https://edgemodders.github.io/EDGEdb/api.html)) and the pages. The VS Code extension is built (DB4 to DB6, not released): Search and Filter, a file's tab, the website's pages in a tab, every game file opening in the EDGE tool that edits it, and an MCP server for assistants; on edgemods.ai, a file's page opens it in VS Code or EDGEkit. The design is in the [docs](https://edgemodders.github.io/EDGEdb/design.html).

EDGEdb is a read-only database of the shipped Cyberpunk 2077 game files, for stock 2.5 and 2.51. Pick a file, a TweakDB record, a material, a scene or a world sector, and see what it is, which files refer to it, what it points to, and where a trail stops because the game does not ship the file it asks for.

It comes in two parts:

| Part | Runs on | What it does |
|---|---|---|
| **The API** | The edgemods.ai server, behind the EDGEmods sign-in | Answers read-only questions about the game files |
| **The extension** | VS Code and EDGEkit | Search and Filter in a side bar view, a file's details in plain words, the graph and heatmap in editor tabs, and MCP tools for assistants |

No game files and no database are in this repository. The database is built from a game installation and loaded into the server's database by its admin.

EDGEdb is part of the [EDGE platform](https://edgemodders.ai) by Edgemodders. It rebuilds a team member's project, [jjsr420/EDGEdb](https://github.com/jjsr420/EDGEdb), under Edgemodders.

## Docs

The [developer docs](https://edgemodders.github.io/EDGEdb/) are built from `docs/` by GitHub Pages.

## Licence

MIT. Not affiliated with or endorsed by CD Projekt RED. Cyberpunk 2077 is a trademark of CD Projekt S.A.
