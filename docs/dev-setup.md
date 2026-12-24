---
title: Dev setup
---

# Dev setup

Every tool installed for EDGEdb on the dev PC, with its version and the exact command. Add a row with each new tool.

| Tool | Version | Used for | Installed |
|---|---|---|---|
| Git | as on the PC | The repository | Already there |
| Node.js | 24 | The API and the extension (planned) | Already there (EDGEmods uses it) |
| Python | 3.13 | The brand badges (`tools/brand/badges.py`) | Already there |
| Chrome | as on the PC | Rendering the brand images (`tools/brand/render.ps1`) | Already there |

## Brand images

`tools/brand/render.ps1` renders `docs/assets/brand/banner.png`, `social.png` and `icon.png` from `tools/brand/brand.html` and `icon.html` with headless Chrome, then the badges with `badges.py`. Run it again when the banner, the icon or a badge changes:

```powershell
.\tools\brand\render.ps1
```

`tools/brand/activity.svg` is the activity bar icon for the extension: the family's HUD brackets around a database.

## The database

Not on this PC and not in this repository. It lives in PostgreSQL on the edgemods.ai server, loaded by the database admin. DB1 works against a small sample.
