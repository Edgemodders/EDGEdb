---
title: Hand tests
---

# Hand tests

The tests a person or a script runs in VS Code: what the automated tests cannot see. Each test is numbered, and so is each step, so a report like "test 1, step 4" points at one thing. EDGEweb's session runs what a script can (EDGEweb's `CLAUDE.md`, "EDGEweb's runs pass tests"); the owner runs what needs their account or their eyes.

| Test | Slice | Status |
|---|---|---|
| [1. The extension against a PC's own API](#1-the-extension-against-a-pcs-own-api) | DB4 | Passed (EDGEweb's run, 2026-12-31 on the PC's clock) |
| [2. The extension signed in on edgemods.ai](#2-the-extension-signed-in-on-edgemodsai) | DB4 | Not run |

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
