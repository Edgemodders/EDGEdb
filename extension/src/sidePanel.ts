// The side bar's view (media/side.js): the Search and Filter boxes, the line above the rows with both states, and
// the results in groups. It draws what the extension works out (core/view.ts); every box and row sends back what the
// player did. Text from EDGEdb is drawn with textContent in the webview, never as HTML.

import * as vscode from 'vscode';
import type { Shown, ViewState } from './core/index.js';
import { page } from './host.js';

export interface SideActions {
  search(q: string): void;
  filter(f: string): void;
  clearSearch(): void;
  clearFilter(): void;
  open(key: string): void;
  openRecord(record: string): void;
  signIn(): void;
}

export class SidePanel implements vscode.WebviewViewProvider {
  static readonly viewType = 'edgedb.search';
  private view?: vscode.WebviewView;
  private last?: { type: 'draw'; search: string; filter: string; shown: Shown; busy: string };
  private message = { type: 'say' as const, text: '', signIn: false };

  constructor(private readonly context: vscode.ExtensionContext, private readonly act: SideActions) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')] };
    view.webview.html = page(view.webview, this.context.extensionUri, {
      title: 'EDGEdb',
      script: 'side.js',
      body: `<main class="side">
  <div class="boxes">
    <label class="box" id="searchBox"><span class="sign search" aria-hidden="true"></span><span class="sr">Search</span><input id="search" type="text" placeholder="Search EDGEdb" spellcheck="false" autocomplete="off"><button type="button" class="x" id="searchClear" title="Clear the Search" aria-label="Clear the Search">×</button></label>
    <label class="box" id="filterBox"><span class="sign filter" aria-hidden="true"></span><span class="sr">Filter</span><input id="filter" type="text" placeholder="Filter" spellcheck="false" autocomplete="off"><button type="button" class="x" id="filterClear" title="Clear the Filter" aria-label="Clear the Filter">×</button></label>
  </div>
  <p class="state" id="line" hidden></p>
  <p class="note" id="message" role="status" hidden></p>
  <button type="button" class="btn go" id="signIn" hidden>Sign in through EDGEmods</button>
  <p class="count" id="count"></p>
  <div id="groups"></div>
  <p class="empty" id="empty" hidden></p>
</main>`,
    });
    view.webview.onDidReceiveMessage((m) => {
      if (m?.type === 'search') this.act.search(String(m.q ?? ''));
      else if (m?.type === 'filter') this.act.filter(String(m.f ?? ''));
      else if (m?.type === 'clearSearch') this.act.clearSearch();
      else if (m?.type === 'clearFilter') this.act.clearFilter();
      else if (m?.type === 'open' && typeof m.key === 'string') this.act.open(m.key);
      else if (m?.type === 'openRecord' && typeof m.record === 'string') this.act.openRecord(m.record);
      else if (m?.type === 'signIn') this.act.signIn();
      else if (m?.type === 'ready') this.send();
    });
    view.onDidDispose(() => { this.view = undefined; });
  }

  draw(state: ViewState, shown: Shown, busy: string): void {
    this.last = { type: 'draw', search: state.search ?? '', filter: state.filter ?? '', shown, busy };
    this.send();
  }

  say(text: string, signIn = false): void {
    this.message = { type: 'say', text, signIn };
    this.send();
  }

  private send(): void {
    if (!this.view) return;
    if (this.last) void this.view.webview.postMessage(this.last);
    void this.view.webview.postMessage(this.message);
  }
}
