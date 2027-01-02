---
title: Hand tests
---

# Hand tests

The tests a person or a script runs in VS Code: what the automated tests cannot see. Each test is numbered, and so is each step, so a report like "test 1, step 4" points at one thing. EDGEweb's session runs what a script can (EDGEweb's `CLAUDE.md`, "EDGEweb's runs pass tests"); the owner runs what needs their account or their eyes.

| Test | Slice | Status |
|---|---|---|
| [1. The extension against a PC's own API](#1-the-extension-against-a-pcs-own-api) | DB4 | Passed (EDGEweb's run, 2026-12-31 on the PC's clock) |
| [2. The extension signed in on edgemods.ai](#2-the-extension-signed-in-on-edgemodsai) | DB4 | Not run |
| [3. A game file in its tool](#3-a-game-file-in-its-tool) | DB6a | Passed (EDGEweb's runs, 2027-01-01; steps 4, 5 and 9 again on 798095c) |
| [4. The website's pages in a tab](#4-the-websites-pages-in-a-tab) | DB5 | Passed (EDGEweb's run, 2027-01-01) |
| [5. An assistant asks EDGEdb](#5-an-assistant-asks-edgedb) | DB5 | Partly run (EDGEweb's run, 2027-01-01): an assistant's own use of steps 4 to 6, and step 7's sign-in, are left |
| [6. Open a page's file in its tool, in VS Code and from edgemods.ai](#6-open-a-pages-file-in-its-tool-in-vs-code-and-from-edgemodsai) | DB6c | Partly run (EDGEweb's run, 2027-01-02): steps 1 to 4 passed; 5 to 8 are the owner's |

## 1. The extension against a PC's own API

**Shows:** the side bar's Search and Filter by every tool's rules, and a file's tab in words, with no sign-in. **For a script.** **Time:** about 10 minutes.

**Needs:**
- VS Code 1.101 or newer, a scratch profile (`--user-data-dir` and `--extensions-dir`) with the REDnode HUD theme for pictures, and the extension's build: `npm ci`, `npm run package -w extension`, then `code --user-data-dir <scratch> --extensions-dir <scratch>/ext --install-extension extension/dist/edgedb-0.1.0.vsix`.
- A PC's own EDGEdb API with `EDGEDB_LOCAL_ADMIN=1` (docs/api.md, "Run it on a PC"): on the dev PC, the full copy in Docker (`edgedb-real`, database `edgedb_recovery`, read through `edgedb_reader`). In the scratch profile's settings: `"edgedb.url": "http://127.0.0.1:<its port>"`.

1. Open EDGEdb in the activity bar. **Expect:** the view **Game files**, its two boxes (Search, Filter) unlit, the words "Search EDGEdb for a file, a record, a scene, a quest or a place"; the title bar has Search... (magnifier) and Filter... (funnel), and no Clear.
2. **Search...**, type `katana`, Enter. **Expect:** results in groups (Files, TweakDB records, and the others that match), each row a name and what it is in words; the line `Search: "katana"` above the rows; "N found"; the magnifier drawn filled; **Clear the Search** right of the funnel; the Search box lit.
3. **Filter...**, type `combat`. **Expect:** the rows narrow as you type to the ones with "combat" in their name or what they are; the line `Search: "katana" · Filter: "combat"`; "Filter: n of the N found"; the funnel filled, and the title bar's one Clear is now **Clear the Filter**; both boxes lit.
4. **Filter...** again, change it to `zzqq`. **Expect:** no rows, and "The Filter "zzqq" hides every result of the Search. Clear the Filter to see them."
5. **Clear the Filter**, then click a row under Files. **Expect:** a tab with the file's name, its key under it, what it is in words (type and folder, how many times stored and how big), **Uses** and **Used by** lists, and **Raw values** folded.
6. In the file's tab, click a file under **Uses**. **Expect:** that file opens in a tab of its own.
7. Open **Raw values**. **Expect:** tables of the key's rows (names, copies, references).
8. **Developer: Reload Window**. **Expect:** the Search and the Filter are as before the reload, and the results come back.
9. **Search...** for `zzqqxx`. **Expect:** "Nothing in EDGEdb matches the Search "zzqqxx". Try other words, or Clear the Search."

**Report:** the step that went otherwise, with a picture in the HUD theme.

**Run:** passed by EDGEweb's script, all 9 steps, with edgedb-0.1.0.vsix from 64cc4e4 in a scratch EDGEkit profile in the HUD theme, against the full copy (2026-12-31 on the PC's clock; katana: 94 found in 8 groups; the Filter `combat`, 13 of the 94). Step 3 named `mesh` then, which leaves none of katana's rows; it names `combat` since. Findings, none a fail, for DB4's next round: (a) the Search box's sign is a circle with no handle (`edgedb.css` `.sign.search`); (b) "94 found" counts what came back while five groups end in "More in EDGEdb"; (c) copies embedded in one file show as identical rows (ma_corpo_katana_action_combat.anims four times); (d) a Why line in a file's tab is not plain words (enemy_basic_street_melee_impact.anims); (e) each box has its own × beside the title's Clear, against the rule of one Clear at a time: the owner's call; (f) from the code: a slow first search's answer could replace a newer one's rows.

## 2. The extension signed in on edgemods.ai

**Shows:** the sign-in through EDGEmods and the live database. **The owner's** (their real account on edgemods.ai, where EDGEdb is open to everyone signed in since 2027-01-01). **Time:** about 5 minutes.

**Needs:** the EDGEmods extension (0.1.1 or newer from main) signed in to https://edgemods.ai, and the EDGEdb extension's build, in the same VS Code; `edgedb.url` empty.

1. Open EDGEdb in the activity bar and **Search...** for `katana`. **Expect:** VS Code asks once whether EDGEdb may use your EDGEmods sign-in; after **Allow**, the results from edgemods.ai.
2. Open a file from the results. **Expect:** its tab, as in test 1 step 5, with nothing asked again.
3. **Look:** are the words for a file plain enough to tell what it is and what it is for? (Yes or no, and what to change.)

**Report:** the step that went otherwise, and the **EDGEdb** output channel's lines.

## 3. A game file in its tool

**Shows:** a file opening in REDcode or the EDGE tool made for it, from the side bar and from a file's tab (DB6a, [Open in a tool](open-in-tools.html)). **For a script**, on the dev PC. **Time:** about 15 minutes.

**Needs:**
- As test 1: a scratch profile in the HUD theme, the extension's build from `main`, `edgedb.url` at a PC's own EDGEdb API on the full copy.
- In the same profile: REDcode with its game folder set (REDbridge running), EDGEmat, EDGEwave and EDGEanim; not EDGEfab (to see **Get EDGEfab...**).

1. **Search...** for `prx8`, then right-click the row `prx8.mesh`. **Expect:** a menu with **Open in Its Tool** and **Open In...** only (no Cut, Copy or Paste).
2. **Open in Its Tool**. **Expect:** REDcode's 3D view of `prx8.mesh` opens in a tab.
3. Click the row. **Expect:** the file's tab, with its game path in cyan under the name, then **Open in REDcode (3D view)** and **Open In...**.
4. **Open In...**. **Expect:** a list, in this order: REDcode (3D view), EDGEmat, then **Get EDGEfab...** with "EDGEfab opens 3D models as props". No REDcode (CR2W editor): REDcode's 3D view is that editor's tab, with the tree behind its **Tree** button.
5. In REDcode's 3D view, press **Tree**. **Expect:** the file's tree, read-only.
6. Click the game path under the name. **Expect:** REDcode's 3D view again (the tab already open comes to the front).
7. In the tab's **Uses**, right-click a `.mi` or `.mt` file, then **Open in Its Tool**. **Expect:** REDcode's CR2W editor on that file.
8. **Search...** for `judy_q` (a plain `judy` finds no sounds among its first files), right-click a `.wem` row, then **Open in Its Tool**. **Expect:** EDGEwave opens the sound.
9. **Search...** for `Preset_Katana`, click the row under **TweakDB records**. **Expect:** REDcode's record page at once, with no list first (REDcode's **Open In...** comes only when another installed tool, such as EDGEhack, claims records).
10. Disable REDcode and EDGEmat, reload the window, and open `prx8.mesh`'s tab. **Expect:** "Opening game files needs REDcode, which reads your game's files." with **Get REDcode**, which opens REDcode's page in the Extensions view. (With EDGEmat on, the tab offers Open in EDGEmat instead.)

**Report:** the step that went otherwise, with a picture in the HUD theme, and the **EDGEdb** output channel's lines (each opening is logged).

**Run:** EDGEweb's script on 2027-01-01, in a scratch profile in the HUD theme against the API on 127.0.0.1:8814; steps 1 to 9 on d0ada39, step 10 on 9dd9a07. Steps 1 to 4, 6, 7, 8 and 10 as expected. Step 5 went otherwise: with the 3D view open, REDcode (CR2W editor) only brought the same tab forward, so the two choices looked the same; the CR2W choice is left out beside REDcode's own views since, and step 5 now presses Tree (step 4 changed with it). Step 9 went otherwise: the record came through a list of one, "Open Record" (the first time after more than 5 seconds); it opens at once since. Step 10's words gained "and EDGEmat". The run also found the same path listed two or three times in a search, the extra rows embedded copies whose pages said the file was not in the game; the search folds them into one row, the file's own key first, since. Steps 4, 5 and 9 ran again on 798095c the same day, as expected: the mesh's list starts with REDcode (3D view), Tree shows the read-only tree, the record opens on REDcode's page (a few seconds of Loading... the first time); a search for `prx8` gave 15 rows, no path twice. Test 3 passed.

## 4. The website's pages in a tab

**Shows:** the website's explorer, map, heatmap and docs in a VS Code tab, with their game paths as links to the tools (DB5's first half). **For a script**, on the dev PC, in the same profile as test 3. **Time:** about 15 minutes.

**Needs:** as test 3.

1. Open `prx8.mesh`'s tab (as test 3, steps 1 to 3), then **Open in the Explorer**. **Expect:** a tab **EDGEdb Explorer** with the file's page as on edgemods.ai/edgedb: no EDGEmods header row, the green **DATABASE** bar on top, the page's numbers filled in from EDGEdb.
2. Click the game path under the name (dotted cyan). **Expect:** REDcode's 3D view of `prx8.mesh`.
3. In **Known names**, right-click a path. **Expect:** **Open in Its Tool** and **Open In...**.
4. Click **Files** in the Database bar, search `judy` in the page's own search box. **Expect:** the results in the same tab; the tab stays the Explorer.
5. Click **Graph** in the Database bar. **Expect:** the same tab, now **EDGEdb Map**, drawing the file-type families.
6. Click a family, then **Explorer ↗** on a file in its panel. **Expect:** the Explorer at that file's page, in the same tab.
7. In a file's page, click **Key JSON**. **Expect:** the answer as JSON in a read-only editor beside the tab; closing it asks nothing.
8. From the view's **...** menu, **Open the Heatmap**, then click a table. **Expect:** the heatmap in the tab, then that table's page in the Explorer.
9. **Open the Docs**, type a word in its search and press Enter. **Expect:** the docs at their top, then the Explorer's search with that word, in the tab.
10. Click the footer's **EDGEMODDERS.AI**. **Expect:** VS Code asks to open https://edgemodders.ai in the browser.

**Report:** the step that went otherwise, with a picture in the HUD theme, and the **EDGEdb** output channel's lines.

**Run:** passed by EDGEweb's script on 2027-01-01 on d0ada39, all ten steps, in test 3's profile. Three small points it saw, changed since: the map's button reads **Explorer ↗** (the team member's page), not "Open in Explorer", so step 6 says so; a page opened in the tab kept the last page's scroll (the docs opened at 900), and now starts at its top; Key JSON opened as an unsaved Untitled file, and now opens read-only.

## 5. An assistant asks EDGEdb

**Shows:** the MCP server asking EDGEdb through VS Code (the broker), and opening a file in its tool (DB5's second half). **For a script**, on the dev PC, in test 3's profile. **Time:** about 15 minutes.

**Needs:** as test 3, and the **EDGEdb** output channel open. For Connect an Assistant, VS Code started with `EDGEDB_CONNECT_HOME` set to a scratch home folder, so no real assistant's settings are touched (never Connect Claude Code or Codex on the real settings). A scratch Claude Code session for steps 4 to 7, with the server added for that session only (EDGEweb's way of running Claude Code in scripted tests).

1. Start VS Code. **Expect:** the output channel says `Assistants' broker on 127.0.0.1:<port>`, and `%APPDATA%\Edgemodders\edgedb\broker.json` exists.
2. **EDGEdb: Connect an Assistant (MCP)...**. **Expect:** a row for each assistant found in the scratch home, then **Copy a JSON entry** and **Reveal the server file**.
3. **Copy a JSON entry**. **Expect:** an `edgedb` entry with the extension's `dist\mcp.js` and `--url http://127.0.0.1:<port>` (from `edgedb.url`).
4. In the scratch Claude Code session with that server, ask: "Using EDGEdb, what does prx8.mesh in road_meshes\r_roadspline_008_2face2fe use?" **Expect:** it calls `edgedb_file` and names the textures and the material (`metal_base_proxy.mt`).
5. Ask: "How is that mesh linked to rt_1x1_no_sidewalk_dirt_24m_d.xbm?" **Expect:** `edgedb_paths`, one step.
6. Ask: "Open that mesh for me." **Expect:** `edgedb_open`; REDcode's 3D view of it opens in VS Code.
7. Clear `edgedb.url`, sign out of EDGEmods in VS Code, then ask step 4 again. **Expect:** through the broker now: VS Code asks for the EDGEmods sign-in once (or the assistant says to sign in to EDGEmods in VS Code). Close VS Code, ask again. **Expect:** "Open VS Code with the EDGEdb extension: the assistant asks EDGEdb through it, with your EDGEmods sign-in."

**Report:** the step that went otherwise, the assistant's answer as it came, and the **EDGEdb** output channel's lines.

**Run:** partly, by EDGEweb's script on 2027-01-01 on 9dd9a07, with `EDGEDB_BROKER_DIR` at a scratch folder. Steps 1 to 3 as expected. Steps 4 to 6 asked of `dist/mcp.js` directly over stdio, with no assistant: `edgedb_file` named both textures and `metal_base_proxy.mt`, `edgedb_paths` gave one step, `edgedb_open` opened the mesh in REDcode's 3D view with both log lines; without `--url` the same through the broker. Before the search fix, `edgedb_paths` to the texture by its name answered "Several files are named..." with one path many times (the embedded copies, folded since). Step 7's last part as expected (with a sentence in front about a broker file left by a VS Code ended hard). Left: an assistant's own use of steps 4 to 6 (a Claude Code chat on the owner's sign-in) and step 7's sign-in, the owner's.

## 6. Open a page's file in its tool, in VS Code and from edgemods.ai

**Shows:** a file's page opening the file in the EDGE tool that edits it: **Open in <tool>** in VS Code's tab, and **Open in VS Code** or **Open in EDGEkit** on edgemods.ai (DB6c, [Open in a tool](open-in-tools.html)). **The owner's** (steps 4 to 7 use their edgemods.ai sign-in and their browser). **Time:** about 10 minutes.

**Needs:** the EDGEdb and EDGEmods extensions from main (F5 from the EDGEmods folder, **EDGEmods + EDGEdb extensions**, or the VSIXes), signed in; REDcode with its game folder; steps 5 to 7 need edgemods.ai's EDGEdb updated with this change (DB6c), and EDGEkit with the same extensions for step 7.

1. In VS Code, **Open the Explorer** (the browser button in EDGEdb's title bar), search `always_loaded`, open the world sector `always_loaded_0.streamingsector`. **Expect:** **Open in REDcode (sector view)** first in the buttons under the key.
2. Press it. **Expect:** REDcode's sector view of it.
3. Open a mesh's file page (search `prx8`, open `prx8.mesh`). **Expect:** **Open in REDcode (3D view)** and **Open In...**; Open In... lists EDGEmat too.
4. Open a record's page (search `Preset_Katana`, a record). **Expect:** **Open in REDcode**, which opens REDcode's record page.
5. On edgemods.ai, signed in, open **Database** and the same world sector. **Expect:** **Open in VS Code** and **Open in EDGEkit** first in its buttons.
6. **Open in VS Code**. **Expect:** the browser asks to open VS Code; then REDcode's sector view of it in VS Code.
7. **Open in EDGEkit**. **Expect:** the same in EDGEkit.
8. **Look:** is it clear from the page which button opens the file and which opens the dossier? (Yes or no, and what to change.)

**Report:** the step that went otherwise, and the **EDGEdb** output channel's lines (a link shows as "Link: /open ...").

**Run:** steps 1 to 4 passed by EDGEweb's script on 2027-01-02 on c3107aa (REDcode main 5061bbc, EDGEmat 0.6.0, REDbridge 0.26.0, a VS Code test copy in the HUD theme, a PC's API): the sector's first button "Open in REDcode (sector view)" opened its sector view (15,126 markers); prx8.mesh had "Open in REDcode (3D view)" and "Open In..." (REDcode, EDGEmat, Get EDGEfab...); the record opened REDcode's record page (126 flats). Two looks, mended since: a file page's Stock buttons sat about 10px lower than the others (`.entity-actions .tabs`), and at 1083px Console took a second row in the Database bar (EDGEmods' `header.css`: a narrower search box and gaps below 1240px; one row from 1000px up, measured). Steps 5 to 8 are the owner's (GD12).
