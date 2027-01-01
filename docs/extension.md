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

The code: `src/core` (no VS Code: `api.ts` the client, `words.ts` the plain words, `view.ts` the Search and Filter rules), `src/host.ts` (the sign-in, the address, the webview page), `src/sidePanel.ts` and `media/side.js`, `src/filePanel.ts` and `media/file.js`, `media/edgedb.css` (the HUD look, the editor's colours first). Every text from EDGEdb is drawn with `textContent`; the webviews run scripts only from `media/` with a nonce and talk to no address.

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
