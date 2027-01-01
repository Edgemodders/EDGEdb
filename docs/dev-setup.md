---
title: Dev setup
---

# Dev setup

Every tool installed for EDGEdb on the dev PC, with its version and the exact command. Add a row with each new tool.

| Tool | Version | Used for | Installed |
|---|---|---|---|
| Git | as on the PC | The repository | Already there |
| Node.js | 24 | The API and the extension | Already there (EDGEmods uses it) |
| npm packages | `express` 5.2.1, `pg` 8.23.1; dev `typescript` ~5.9.3, `@types/express` 5.0.6, `@types/pg` 8.23.1, `@types/node` ^24 (releases at least two weeks old, as in EDGEmods) | The API | `npm ci` in the checkout (2026-12-24) |
| npm packages for the extension | dev `@types/vscode` 1.101.0, `@vscode/vsce` 4.1.0, `esbuild` 0.28.2, `ovsx` 1.5.0 (2026-12-10), `typescript` ~5.9.3 (the versions EDGEmods' extension uses, ovsx at least two weeks old) | Building, packaging and publishing the extension | `npm install` in the checkout (2027-01-01) |
| Docker Desktop | 29.10.2 (server) | A throwaway PostgreSQL for the tests | Already there; started for the tests |
| `postgres:18` image | PostgreSQL 18.7 (the server runs 18.4) | The test database | `docker pull postgres:18` (2026-12-24, 676 MB) |
| `nginx:stable-alpine` image | nginx 1.30.9 | The sign-in gate's test (`api/test/gate.test.mjs`) | `docker pull nginx:stable-alpine` (2026-12-24) |
| Python | 3.13 | The brand badges (`tools/brand/badges.py`) | Already there |
| Chrome | as on the PC | Rendering the brand images (`tools/brand/render.ps1`) | Already there |

## Brand images

`tools/brand/render.ps1` renders `docs/assets/brand/banner.png`, `social.png` and `icon.png` from `tools/brand/brand.html` and `icon.html` with headless Chrome, then the badges with `badges.py`. Run it again when the banner, the icon or a badge changes:

```powershell
.\tools\brand\render.ps1
```

`tools/brand/activity.svg` is the activity bar icon for the extension: the family's HUD brackets around a database.

## The database

Not on this PC and not in this repository. It lives in PostgreSQL on the edgemods.ai server, loaded by the database admin. The API's tests build a small made-up sample instead (`api/test/fixture.sql`), in a container that `npm test -w api` starts and removes ([the API](api.html), "Tests").
