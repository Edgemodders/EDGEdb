// The EDGEdb extension (docs/design.md, "The extension"; DB4): the side bar's Search and Filter over EDGEdb's one
// search box, and a file's tab in plain words. It signs in through the EDGEmods extension: VS Code asks the player
// once, and EDGEmods hands EDGEdb a 15-minute pass that works only for EDGEdb (host.ts). The calls go to
// edgemods.ai/edgedb, or to the address in `edgedb.url`.

import * as vscode from 'vscode';
import { EdgedbError, groups, shown, type ViewState } from './core/index.js';
import { FilePanels } from './filePanel.js';
import { client, log, pass, sayError } from './host.js';
import { openPath, openRecord, pathArg, recordArg } from './opens.js';
import { SidePanel } from './sidePanel.js';
import { WebPanels } from './webPanel.js';
import { connectAssistant, startAssistants } from './assistants.js';

const STATE = 'edgedb.view';

export function activate(context: vscode.ExtensionContext) {
  // The Search and the Filter are kept when VS Code restarts (every tool's rule); the results are asked for again.
  const saved = context.globalState.get<{ search?: string; filter?: string }>(STATE) ?? {};
  const state: ViewState = { search: saved.search, filter: saved.filter };
  let busy = '';
  const web = new WebPanels(context);
  const files = new FilePanels(context, (key) => web.open('explorer', `#/file/${encodeURIComponent(key)}`));
  const side = new SidePanel(context, {
    search: (q) => runSearch(q),
    filter: (f) => setFilter(f),
    clearSearch: () => clearSearch(),
    clearFilter: () => setFilter(undefined),
    open: (key) => files.open(key),
    openRecord: (record) => void openRecord(record),
    signIn: () => signIn(),
  });

  const update = () => {
    void vscode.commands.executeCommand('setContext', 'edgedb.searchOn', !!state.search);
    void vscode.commands.executeCommand('setContext', 'edgedb.filterOn', !!state.filter);
    void context.globalState.update(STATE, { search: state.search, filter: state.filter });
    side.draw(state, shown(state), busy);
  };

  async function runSearch(q: string | undefined) {
    const words = q?.trim();
    if (!words) return clearSearch();
    state.search = words;
    busy = 'Searching...';
    side.say('');
    update();
    try {
      const answer = await client().search(words);
      state.results = groups(answer.sections);
    } catch (err) {
      state.results = [];
      side.say(sayError(err), err instanceof EdgedbError && err.signIn);
    }
    busy = '';
    update();
  }

  function clearSearch() {
    state.search = undefined;
    state.results = undefined;
    side.say('');
    update();
  }

  function setFilter(f: string | undefined) {
    state.filter = f?.trim() || undefined;
    update();
  }

  async function signIn() {
    if (await pass(true)) {
      side.say('');
      if (state.search) await runSearch(state.search);
    }
  }

  async function searchCommand() {
    const q = await vscode.window.showInputBox({
      title: 'EDGEdb: Search',
      prompt: 'Files, TweakDB records, labels, scenes, quests, world sectors, materials: a word of 3 letters or more',
      value: state.search ?? '',
    });
    if (q !== undefined) await runSearch(q);
  }

  function filterCommand() {
    const box = vscode.window.createInputBox();
    box.title = 'EDGEdb: Filter';
    box.prompt = 'Narrows what the view shows, as you type: every word, in a name or what it is';
    box.value = state.filter ?? '';
    // As you type; closing the box keeps what you typed (every tool's rule).
    box.onDidChangeValue((v) => setFilter(v));
    box.onDidAccept(() => box.hide());
    box.onDidHide(() => box.dispose());
    box.show();
  }

  context.subscriptions.push(
    log,
    // Links from edgemods.ai's EDGEdb pages (Open in VS Code, Open in EDGEkit; the owner, 2027-01-01):
    // <editor>://edgemodders.edgedb/open?path=<game path> opens the file in its tool, /record?name=<record> a TweakDB
    // record in REDcode. Opening is all a link can do: the tool opens the game's file read-only, as Game Assets does.
    vscode.window.registerUriHandler({
      handleUri: (uri) => {
        const q = new URLSearchParams(uri.query);
        const path = (q.get('path') ?? '').slice(0, 500);
        const name = (q.get('name') ?? '').slice(0, 300);
        log.appendLine(`Link: ${uri.path} ${path || name || '(nothing named)'}`);
        if (uri.path === '/open' && /^[A-Za-z0-9_.-]+(?:[\\/][^\\/\s<>"|?*]+)+\.[A-Za-z0-9_]{1,24}$/.test(path)) return void openPath(path);
        if (uri.path === '/record' && /^[A-Za-z_][\w.]*$/.test(name)) return void openRecord(name);
        void vscode.window.showWarningMessage('That EDGEdb link names no game file or record this version of the EDGEdb extension can open.');
      },
    }),
    vscode.window.registerWebviewViewProvider(SidePanel.viewType, side),
    vscode.commands.registerCommand('edgedb.search', searchCommand),
    // The same Search, drawn filled while a search is on, as Filter's funnel is (the owner's rule, 2026-12-28).
    vscode.commands.registerCommand('edgedb.searchChange', searchCommand),
    vscode.commands.registerCommand('edgedb.clearSearch', clearSearch),
    vscode.commands.registerCommand('edgedb.filter', filterCommand),
    vscode.commands.registerCommand('edgedb.filterChange', filterCommand),
    vscode.commands.registerCommand('edgedb.clearFilter', () => setFilter(undefined)),
    vscode.commands.registerCommand('edgedb.signIn', signIn),
    vscode.commands.registerCommand('edgedb.openKey', async (key?: string) => {
      const k = typeof key === 'string' ? key : await vscode.window.showInputBox({ title: 'EDGEdb: Open a file', prompt: "A file's key, such as depot:1234567890", placeHolder: 'depot:...' });
      if (k?.trim()) files.open(k.trim());
    }),
    // A game file in its tool (docs/open-in-tools.md): from a row's right-click, a file tab's buttons, or another
    // extension with the game path. Open In... lists every tool that opens it, REDcode's CR2W editor last.
    vscode.commands.registerCommand('edgedb.openInTool', (arg?: unknown) => openPath(pathArg(arg))),
    vscode.commands.registerCommand('edgedb.openInToolPick', (arg?: unknown) => openPath(pathArg(arg), true)),
    vscode.commands.registerCommand('edgedb.openRecordIn', (arg?: unknown) => openRecord(recordArg(arg))),
    // The web version's pages in a tab (DB5), as on edgemods.ai/edgedb/.
    vscode.commands.registerCommand('edgedb.openExplorer', () => web.open('explorer')),
    vscode.commands.registerCommand('edgedb.openMap', () => web.open('graph')),
    vscode.commands.registerCommand('edgedb.openHeatmap', () => web.open('heatmap')),
    vscode.commands.registerCommand('edgedb.openDocs', () => web.open('docs')),
    // Assistants (DB5): the MCP server and the broker it asks through; Connect an Assistant as every EDGE tool.
    vscode.commands.registerCommand('edgedb.mcpSetup', () => connectAssistant(context)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if ((e.affectsConfiguration('edgedb.url') || e.affectsConfiguration('edgemods.site')) && state.search) void runSearch(state.search);
    }),
  );
  update();
  void startAssistants(context);
  if (state.search) void runSearch(state.search);
  return { apiVersion: 1 };
}

export function deactivate() {}
