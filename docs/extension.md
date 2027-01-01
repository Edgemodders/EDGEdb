---
title: Extension
---

# The EDGEdb extension

`extension/`: EDGEdb in VS Code and EDGEkit (`edgemodders.edgedb`), slice DB4, built 2027-01-01. The design is in [Design](design.html), "The extension". Not released yet.

## What it does

| Part | What |
|---|---|
| The side bar | EDGEdb in the activity bar. **Search...** (the magnifier) asks the API's one search box (`/api/search`) across files, TweakDB records and labels, script names, materials, missing files, scenes, world sectors, quest phases and planning documents; the results in groups, in plain words. **Filter...** (the funnel) narrows them as you type, by every word. Both show in a line above the rows and in the view's two boxes, each with its own Clear; one Clear button in the title bar, right of the funnel; the magnifier drawn filled while a search is on; an empty list says which of the two emptied it; both kept when VS Code restarts |
| A file's tab | From `/api/graph/file/<key>` in words: what it is, where it is, how many times it is stored and how big, why it is missing when EDGEdb explains it; **Uses** and **Used by**, each file opening its own tab; **Raw values** from `/api/key/<key>`, one click away |
| Signing in | Through the EDGEmods extension (DB2): `vscode.authentication.getSession('edgemods', ['edgedb'])`; a call goes with the pass VS Code already has, or none, and a 401 asks for the sign-in once. Without the EDGEmods extension it offers to install it |
| Where it asks | `<edgemods.site>/edgedb`, so https://edgemods.ai/edgedb for most people; `edgedb.url` overrides it, such as a PC's own API |
| Open in a tool (DB6a, [Open in a tool](open-in-tools.html)) | A file's tab: its game path as a link to the main tool, **Open in ...** and **Open In...** (every installed tool that opens it, REDcode's CR2W editor last, and **Get ...** for an EDGE tool that is not installed). A right-click on a file in the side bar or a tab's lists: **Open in Its Tool**, **Open In...**; on a TweakDB record: **Open Record In...** (REDcode's `redcode.openTweakRecordIn`); a click on a record does the same. The tools come from their own `edgemodders.opens` `files` entries, else from the table in `core/opens.ts` (`FALLBACK`, each tool's command as it is today). Commands `edgedb.openInTool` and `edgedb.openInToolPick` take a game path, for other extensions too |
| Assistants (DB5) | An MCP server (`dist/mcp.js`, `src/mcp.ts`) with five tools: `edgedb_search`, `edgedb_file` (a file by key or game path, with what it uses and what uses it), `edgedb_neighbourhood`, `edgedb_paths` (the chains linking two files) and `edgedb_open` (VS Code opens it in its tool). VS Code's own agents see it with no setup (`mcpServerDefinitionProviders`); **EDGEdb: Connect an Assistant (MCP)...** connects Claude Code, Codex, Claude Desktop and the others (`core/connect.ts`, copied from EDGEmods'). The server runs as its own process, so it asks through the **broker** (`core/broker.ts`): the extension answers on 127.0.0.1 with a token new at each start, written with its port to `%APPDATA%\Edgemodders\edgedb\broker.json`, and does the work with the sign-in it holds; the pass never leaves VS Code. Without VS Code the server says to open it. `--url <address>` asks a PC's own API straight, with no broker. The extension starts with VS Code (`onStartupFinished`) so the broker is there |
| The website's pages in a tab (DB5) | The explorer, the database map, the heatmap and the docs, the same files the site serves from `web/` (the build copies them into `extension/web/`), in one tab: the buttons in the view's title bar after Filter (a browser, a diagram, a table and a book) or the same in its **...** menu (**Open the Explorer**, **Open the Database Map**, **Open the Heatmap**, **Open the Docs**), or a file's tab (**Open in the Explorer**, at its `#/file/` page). `core/webpage.ts` loads a page as it is, with VS Code's kind of policy (`connect-src 'none'`), a base address in `web/`, and the bridge first; EDGEmods' header row is left out (its links are the website's), the Database bar stays. The bridge (`media/bridge.js`): the page's `api/...` and `health` calls become messages, answered by `EdgedbClient.raw` with the pass, which never enters the page; a link to another page opens it in the same tab, a `#/` route stays in the page, a raw JSON link opens in an editor, an outside link goes to the browser through VS Code's own prompt; every game path shown as plain text becomes a link to its tool, and a link whose text is a path gets the right-click |

The code: `src/core` (no VS Code: `api.ts` the client, `words.ts` the plain words, `view.ts` the Search and Filter rules, `opens.ts` which tools open a game path, `webpage.ts` a web page for a tab), `src/opens.ts` (runs them: REDcode's API or the tool's command), `src/webPanel.ts` and `media/bridge.js` (the web pages' tab), `src/host.ts` (the sign-in, the address, the webview page), `src/sidePanel.ts` and `media/side.js`, `src/filePanel.ts` and `media/file.js`, `media/edgedb.css` (the HUD look, the editor's colours first). Every text from EDGEdb is drawn with `textContent`; the webviews run scripts only from `media/` with a nonce and talk to no address.

## Build, test, package

```bash
npm ci                                  # at the top of the checkout
npm test -w extension                   # typecheck, build, then the tests against the real API on the sample database
npm run package -w extension            # extension/dist/edgedb-<version>.vsix
code --install-extension extension/dist/edgedb-0.1.0.vsix
```

The tests start the API on a fresh sample database as the API's own tests do (PostgreSQL from `EDGEDB_TEST_ADMIN_URL`, or a throwaway `postgres:18` in Docker). GitHub's Tests workflow runs them and packages the `.vsix` on every push.

## Trying it on a PC without signing in

Point `edgedb.url` at a PC's own EDGEdb API, which answers with no pass when it runs with `EDGEDB_LOCAL_ADMIN=1` (docs/api.md, "Run it on a PC"):

```json
"edgedb.url": "http://127.0.0.1:8812"
```

## Release

`.github/workflows/release.yml`, started by hand, as EDGEfx's: without **Make a release** it tests and builds the `.vsix` as an artifact; with it, from main only, it stops first unless `extension/CHANGELOG.md` has a section for the version (`tools/release-notes.mjs`) and the README's status line names it (`tools/release/readme-check.mjs`, REDnode's as it is), then publishes to the VS Code Marketplace (`VSCE_PAT`) and Open VSX (`OVSX_PAT`) and makes the GitHub release with the tag `v<version>`. No Nexus page (the owner, 2027-01-01). Nothing is released without the owner's go for that version, after its hand tests ([Hand tests](testing.html)).
