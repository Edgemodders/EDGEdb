---
title: Open in a tool
---

# Opening a game file in its tool (DB6)

**The owner's go, 2027-01-01** ("yes": build DB6a, then DB5, and file the requests of DB6b). **DB6a built the same day** ([Extension](extension.html), "Open in a tool"; hand test 3 in [Hand tests](testing.html)).

**Asked by the owner, 2027-01-01:** from the EDGEdb extension, a file opens in REDcode's CR2W editor, and when another EDGE tool is installed that is made for it, in that tool's editor: a material in EDGEmat, a sound or voice line in EDGEwave, and so on for any tool an EDGEdb file type would naturally call. The owner agreed the proposal below on 2027-01-01.

## What is there already

Read in each tool's code on 2027-01-01 (file and line references in this page's history, the survey of that day).

| Tool | Opens a game file or record by | Takes | File types or records |
|---|---|---|---|
| REDcode | API `openFile(gamePath)`; `openMesh`, `openSector`, `openAnimation`; command `redcode.openAssetInEditor` | a game path | **every CR2W file**, read-only; its own views for `.mesh` (3D), `.streamingsector` (sector view), `.anims`, `.xbm` (texture), `.wem`/`.opus` (audio), `.opusinfo` (sounds) |
| REDcode | `redcode.openTweakRecord`, `redcode.openTweakRecordIn` | a record's path or `0x` id | every TweakDB record; **Open In...** lists the tools that claim it |
| EDGEmat | command `edgemat.openMesh` | a game path, or `{ mesh, appearance }` | `.mesh`, `.mlsetup`, `.mltemplate` (`.mi`, `.mt` "come later") |
| EDGEwave | command `edgewave.openSound` | `{ path }`, or `{ soundHash, eventHash }` | `.wem` voice lines and other game sounds; sound effects by hash |
| EDGEfx | command `edgefx.openEffect` | `{ path, name }` | `.effect` (and `.particle`, unconfirmed) |
| EDGEquest | command `edgequest.open` | a game path | `.quest`, `.questphase`, `.scene` |
| EDGEfab | command `edgefab.openInEdgefab` | `{ kind: "mesh", path }` | `.mesh` (props) |
| EDGEanim | command `edgeanim.game.open` | `{ path }` | `.anims` (through REDcode's view) |
| EDGEhack | command `edgehack.openQuickhack` | a record | quickhack records |
| EDGEdirector, EDGEnpc, EDGEmap | none for a game path | | their own files only |

Only REDcode opens `.ent`, `.app`, `.xbm`, `.mi`, `.mt`, `.inkwidget`, `.inkatlas`, `.journal`, `.workspot`, `.rig` and `.morphtarget`, and no tool opens `.bnk`. No tool handles a `vscode://` link for a game file.

**The contract that fits:** REDcode already lets a tool claim what it opens, in its own `package.json` (REDcode's [API page](https://edgemodders.github.io/REDcode/api.html), "Opening TweakDB records in your tool"; REDcode issue #22):

```json
"edgemodders": { "opens": [ { "tweakdb": { "type": "Item", "flat": "itemType", "is": "ItemType.Prt_Program" }, "command": "edgehack.openQuickhack" } ] }
```

REDcode reads it from every installed extension, running or not. Records are read today; `"files"` entries are planned and not read yet. No tool declares one yet (EDGEhack uses a menu entry instead).

## The proposal

**One contract, not a list in EDGEdb.** EDGEdb reads the same `edgemodders.opens` declarations REDcode reads, with `"files"` entries added to the contract. A tool says once what it opens, and every EDGE tool that shows game files offers it: EDGEdb's tabs and side bar, REDcode's Game Assets and Project views, and any later one.

```json
"edgemodders": { "opens": [
  { "files": { "ext": ["mesh", "mlsetup", "mltemplate"] }, "command": "edgemat.openMesh" },
  { "files": { "ext": ["wem"] }, "command": "edgewave.openSound" }
] }
```

| Point | Proposed |
|---|---|
| A `files` entry | `ext`: file extensions without the dot, matched without case, that the tool is the first choice for; `also`: types it opens too, after the first choice (EDGEmat's `.mesh`, which opens first in REDcode's 3D view); later perhaps `under` (a folder prefix, such as `base\localization\` for voice lines) |
| The argument | One, as for records: the game path as a string (`base\...\x.mesh`). EDGEmat and EDGEquest take that today; EDGEwave, EDGEfx, EDGEfab and EDGEanim take an object, so each would also take a string, or the entry says `"arg": "path"` for `{ path }` (REDcode's to settle) |
| Which wins the main button | The first tool that claims the type, in a fixed order: the specialist tools first, REDcode's CR2W editor last, always there as the raw view. Later, a setting `edgedb.openWith` keeps a player's choice per type |
| Records | EDGEdb hands a record to REDcode's `redcode.openTweakRecordIn`, which already lists the claiming tools: EDGEdb works out no claims of its own |
| Until tools declare | EDGEdb carries the table above as a fallback (the tool, its command, the argument it takes today), each row dropped once that tool declares. So it works before any tool changes, and no tool is changed from here |

## In the EDGEdb extension

| Where | What |
|---|---|
| A file's tab | Under the title, **Open in EDGEmat** (the main tool for the type), and **Open In...** listing every installed tool that opens it, with **REDcode (CR2W editor)** last. A record's tab, when there is one, gets **Open In...** through REDcode |
| The side bar | A click still opens EDGEdb's own tab (what the file is, what uses it); a right-click on a row adds **Open in <tool>** and **Open In...** (a webview context menu, VS Code 1.80+) |
| A tool not installed | Said plainly: "EDGEwave opens sounds. Get EDGEwave" opens its page in VS Code's Extensions view; installing is the player's click there. Only for EDGE tools in the table |
| No REDcode, or no game folder | "Opening game files needs REDcode and your game folder", with **Get REDcode** or REDcode's own setting. EDGEdb's pages keep working without either |
| The game's version | EDGEdb answers for the stock 2.51 files (or 2.5, when picked); the tools open the player's own game through REDbridge. A file the player's game does not have is the tool's answer to give, and EDGEdb's tab says which build its row is from |
| The MCP server (DB5) | A tool `edgedb_open` that hands the opening to VS Code through a link, as EDGEmods' `mods_install` does; the assistant opens nothing itself |

## Names as links, in VS Code only (the owner's example, 2027-01-01)

"These .mesh filenames could be links only in the EDGEdb extension and then open the REDcode 3D viewer or CR2W editor", and "same with .wave, .anim and other file paths or file names shown without a link under them": **every** game path or file name the explorer's pages show without a link of their own (a file's **Known names**, the Uses and Used by lists, search results, a scene's or sector's files, the tables) becomes a link when the page is in a VS Code tab, and stays plain text on the website. Each opens in its tool from the table above: a sound or voice line (`.wem`, `.opus`, `.opusinfo`) in EDGEwave, or REDcode's audio view without it; an `.anims` in REDcode's animation view (EDGEanim's when installed); a `.mesh` in the 3D view; anything else in REDcode's CR2W editor. A bare file name with no folder is looked up to its full path first (EDGEdb's search), and opens only when it names one file.

| Point | Proposed |
|---|---|
| Where | The web version's pages in editor tabs are DB5: the same files the site serves, with a small bridge loaded first that passes their `api/...` calls to the extension. The bridge also marks each game path it finds in the page (an element the explorer already draws a path in) as a link, only when the page runs in VS Code; on edgemods.ai nothing changes |
| What a click does | The file's main tool, as above: for a `.mesh`, REDcode's 3D view (`openMesh`), or EDGEmat when the player picked it; for most other types REDcode's CR2W editor (`openFile`), read-only. A right-click or the link's small menu lists every tool that opens it (**Open In...**) |
| EDGEdb's own file tab (DB4) | The same now: the file's name under the title is a link, and the tab's **Open in ...** buttons (above) |
| The page's code | The team member's pages stay as they are: the bridge adds the links after a page draws, from the paths in the page, and hands a click to the extension as a message. The webview still talks to no address, and no pass enters it |

## On the website (later)

edgemods.ai/edgedb/ could offer **Open in VS Code** on a file's page: a link `vscode://edgemodders.edgedb/open/<key>` that the extension handles by opening the file's tab, with the buttons above. It needs the extension installed, and the link handler is EDGEdb's (no `?` or `#` in it, as EDGEmods' links).

## Slices

| Slice | What | Its test |
|---|---|---|
| DB6a | `extension/src/core/opens.ts` (no VS Code: reads declarations and the fallback table, picks the tools for a game path), the file tab's buttons and its name as a link, the side bar's right-click, records through REDcode, the words for a missing tool |
| DB5 with links | The web pages in tabs through the bridge (DB5), with the game paths in them as links to the tools (above) | Automated, with stand-in extensions; EDGEweb's scripted run with REDcode and EDGEmat installed; the owner's look |
| DB6b | Requests to REDcode for `"files"` entries in the contract, and to each tool to declare (and take a string). **Filed 2027-01-01** with the owner's yes: [REDcode#70](https://github.com/Edgemodders/REDcode/issues/70) (the shape, and EDGEanim), [EDGEmat#39](https://github.com/Edgemodders/EDGEmat/issues/39), [EDGEwave#20](https://github.com/Edgemodders/EDGEwave/issues/20), [EDGEfx#3](https://github.com/Edgemodders/EDGEfx/issues/3), [EDGEquest#15](https://github.com/Edgemodders/EDGEquest/issues/15), [EDGEfab#16](https://github.com/Edgemodders/EDGEfab/issues/16), [EDGEhack#8](https://github.com/Edgemodders/EDGEhack/issues/8) (its tweakdb claims, which REDcode reads already) | Each tool's own; EDGEdb drops each fallback row |
| DB6c | The website's Open in VS Code link and the extension's link handler; `edgedb_open` in the MCP server. **Built 2027-01-01** (the owner: "a way to jump from a file to the EDGE tool that edits it", and from the website "open VSCode to the proper EDGEkit editor tab"): in VS Code's tab, the bridge puts **Open in <tool>** (the file tab's words) and **Open In...** first in a file, scene, sector or quest phase page's actions, and **Open in REDcode** on a record's page; on edgemods.ai, `tools/edgemods-header.js` puts **Open in VS Code** and **Open in EDGEkit** there, links to `vscode://edgemodders.edgedb/open?path=<game path>` (or `edgekit://`, `/record?name=`), which the extension's link handler opens in the tool. `edgedb_open` came with DB5 | Automated: both sets of buttons and their messages or links in headless Chrome against a PC's API (5 page types); the owner's hand test 6 |

## Open, for the owner

| Question | Proposed |
|---|---|
| Use and extend REDcode's contract, rather than a list of EDGEdb's own | Yes: one declaration per tool serves every EDGE tool, and REDcode already reads records this way |
| What a click on a row does | Opens EDGEdb's tab as today; the tools are on the tab's buttons and the right-click |
| Filing the requests of DB6b (REDcode, EDGEmat, EDGEwave, EDGEfx, EDGEquest, EDGEfab, EDGEanim, EDGEhack) | After the owner agrees the shape; DB6a works without them |
| Suggesting a tool that is not installed | Yes, only EDGE tools, and only as a link to its page |
| Types no tool but REDcode opens (`.ent`, `.app`, `.mi`, `.mt`, `.inkwidget`...) and `.bnk`, which nothing opens | REDcode's CR2W editor for now; EDGEmat's `.mi`/`.mt` and an EDGEnpc or EDGEfab claim on `.ent`/`.app` are those tools' to add |
