# Changelog

What changed in each release of the EDGEdb extension for VS Code. The Marketplace and Open VSX show this file; the API's and the website's changes are in [docs/changelog.md](https://github.com/Edgemodders/EDGEdb/blob/main/docs/changelog.md). Same convention as every Edgemodders repo: a line under **Unreleased** with each change a player or modder would notice, grouped **New**, **Changed**, **Fixed**, **Other**; renamed to the version at each release.

## Unreleased

### New

- EDGEdb in the activity bar: **Search...** asks EDGEdb across the game's files, TweakDB records and labels, script names, materials, scenes, world sectors, quest phases and planning documents, with the results in groups and in plain words.
- **Filter...** narrows the results as you type. Both show in the view's header and in its two boxes, each with its own Clear; an empty list says which of the two emptied it; both are kept when VS Code restarts.
- A file's tab: what it is, where it is stored, why it is missing when it is, what it uses and what uses it (each opens in its own tab), and the raw values one click away.
- Signing in through the EDGEmods extension: VS Code asks once, and EDGEdb gets a short-lived key that works only for EDGEdb. An address with no EDGEdb behind it (such as `edgemods.site` left at a PC's own site) is named, with the two settings that choose it.
- Open a game file in its tool: a file's tab has its game path as a link, **Open in ...** for the tool made for it, and **Open In...** for every tool that opens it, with REDcode's CR2W editor last (not beside REDcode's 3D, animation or sector view, which are that editor's own tab with its Tree button). A `.mesh` opens in REDcode's 3D view, a material setup in EDGEmat, a sound or voice line in EDGEwave, an animation in EDGEanim, an effect in EDGEfx, a quest or scene in EDGEquest. Right-click a file in the side bar or in a tab's lists for the same. A tool that is not installed is offered as a link to its page.
- The website's pages in a tab have **Open in <tool>** (and **Open In...**) first in a file's, scene's, sector's or quest phase's buttons, and **Open in REDcode** on a record's page. Links from edgemods.ai's EDGEdb pages (**Open in VS Code**, **Open in EDGEkit**) open the file in its tool here.
- A TweakDB record in the side bar opens at once on REDcode's record page, or, when another tool claims records, through REDcode's **Open In...**.
- For assistants: an MCP server with EDGEdb's questions (search, a file in full, its neighbourhood, how two files are linked) and asking VS Code to open a file in its tool. VS Code's own agents see it at once; **EDGEdb: Connect an Assistant (MCP)...** (also in the view's **...** menu, as in the other EDGE tools) connects Claude Code, Claude Desktop and the others. It asks EDGEdb through VS Code, so your sign-in never leaves VS Code.
- The website's pages in a tab: the Explorer, the Database Map, the Heatmap and the Docs, the same pictures as on edgemods.ai/edgedb, from the buttons in the view's title bar (after Filter) or its **...** menu, or a file's tab (**Open in the Explorer**). Every game path they show is a link that opens the file in its tool, with a right-click for the others; links between the pages stay in the tab, each page starting at its top, and a raw JSON link opens read-only in an editor.
