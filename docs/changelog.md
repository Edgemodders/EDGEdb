---
title: Changelog
---

# Changelog

What changed in each EDGEdb release, for players and modders. Each release takes its notes from its section here.

How to keep it (the convention in every Edgemodders repo):

- With each change a player or modder would notice, add a line under **Unreleased** in the same commit, in its group: **New**, **Changed**, **Fixed** or **Other**. One change per line. Leave out what only the tests see.
- Before a release, rename **Unreleased** to `## <version> (<date>)` and start a new empty **Unreleased** above it.
- Links are full URLs, since the same text goes to GitHub and other sites.

## Unreleased

### New

- EDGEdb is on edgemods.ai at https://edgemods.ai/edgedb/, for the people EDGEmods lets in: the 2.51 database (recovery-v1) with its pages, signed in through EDGEmods.
- EDGEdb's pages are pages of edgemods.ai, as EDGEmod Reviews' are: EDGEmods' own header row, exactly as on its other pages, with your account menu and Database marked, and under it a Database bar (Overview, Files, ... Console) in the look of the Reviews bar. The footer's EDGEMODDERS.AI links to https://edgemodders.ai.
- The database map and every file-type family's view are worked out when EDGEdb starts, so they open at once, not after half a minute.
- The EDGEdb API: read-only answers about the game files (names, references both ways, stored copies, explanations of missing files, scenes, quests, world sectors, imported structures, one search box across all of them), with the original's routes and answers. Every session is read-only, every question times out, there is a rate limit per person, errors tell a visitor nothing internal, and the SQL console is for admins.
- Searching is fast on the full database: indexes for the words searched (`api/sql/search-indexes.sql`, added after a load), and the overview's counts ready when the API starts. The search box asks for one word of 3 letters or more.
- The team member's pages on the site, at edgemods.ai/edgedb/: the explorer, the database map (file-type families, one family, one file), the heatmap of every table, the SQL console and their docs. The API answers the graph's questions (`/api/graph/...`, `/api/path`, `/api/heatmap`); the map is ready when the API starts. The explorer's title reads "Explore EDGEDB", in EDGEmods' colours.
- EDGEdb uses your EDGEmods sign-in: at edgemods.ai/edgedb/ in a browser signed in to EDGEmods, and from VS Code with a short-lived pass the EDGEmods extension lends after asking you once. Open to everyone signed in to EDGEmods since 2027-01-01 (admins only before, while it was put together); the SQL console stays with admins.

### Changed

- The header row shown before EDGEmods' own arrives matches it: Recent (once New) and News.
- EDGEdb's pages follow the theme picked on edgemods.ai: in the Red HUD the pages, the database map, the heatmap, the Overview's chart and the console's graph are red, with a chart palette of their own (corals, oranges, ambers, cyan, sky blues and teals; `red` in `api/palette.json`). The account menu has the theme picker, and picking one loads the page again in it.
- A file's, scene's, sector's, quest phase's or record's page has **Open in VS Code** and **Open in EDGEkit**: with the EDGEdb extension there, the file opens in the EDGE tool that edits it (REDcode's sector or 3D view, EDGEmat, EDGEwave, ...).
- The graphs' colours come from edgemods.ai's own palette: greens, cyans, yellows and blues, with the warm and cool colours next to them and softer versions of the core colours, in the database map, the heatmap, the Overview's explanation chart and the console's graph. No more pinks and purples. The original colours are kept in `api/palette.json` to switch back to.

### Fixed

- A file page's Stock 2.51 and Stock 2.5 buttons line up with its other buttons.

- The explorer's tables fit their box instead of scrolling sideways with room to spare: the Overview's "Two builds, side by side", a quest's nodes, a sector's descriptors and variants, a record's editions and fields, and the lists on a phone. They were held to a width meant for the docs' wide tables, and their first column to 30% of it; headings of several words may now take two lines.
- The search lists a file once: a file embedded in others has keys of its own, and its copies showed as extra rows of the same path, whose pages said the file was not in the game. The file's own key comes first.
- The SQL console said "API down: HTTP 404" on edgemods.ai: it asked the site's top for /health instead of EDGEdb's.
- On a phone, the heatmap's panel no longer covers the header.
- A file's Local connections graph centres the file's name in its box; it started at the middle.
- EDGEdb's pages have edgemods.ai's tab icon and its thin yellow scrollbars, as on its other pages.
- The database map's Open in Explorer and its links to tables, the search box on the map and the docs pages, and a click on the heatmap open EDGEdb's explorer; they went to EDGEmods' home page.
- On the detail pages (file, scene, world sector, quest phase, record), the row of numbers no longer touches the panels under it, nor the file page's header above it.

### Other

- The repository, its docs site and its brand images.
