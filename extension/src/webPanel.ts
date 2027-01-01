// The web version's pages in a VS Code tab (DB5): the explorer, the database map, the heatmap, the console and the
// docs, the same files the website serves (copied into web/ at build). The bridge (media/bridge.js) passes a page's
// api/... calls here, and they go to EDGEdb with the pass, which never enters the page. One tab, moving between
// pages as its links go; a game path in it opens in its tool (opens.ts).

import * as fs from 'node:fs';
import * as vscode from 'vscode';
import { fileOf, titleOf, webPageHtml } from './core/index.js';
import { client, log } from './host.js';
import { openPath } from './opens.js';

const MAX_BODY = 64 * 1024;

export class WebPanels {
  private panel?: vscode.WebviewPanel;
  private page = 'explorer';

  constructor(private readonly context: vscode.ExtensionContext) {}

  /** Opens a page (`explorer`, `graph`, `heatmap`, `console`, `docs`, `docs-api`...) at a #/ route, in the one tab. */
  open(page: string, hash = ''): void {
    const file = fileOf(page);
    if (!file) return;
    const web = vscode.Uri.joinPath(this.context.extensionUri, 'web');
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel('edgedb.web', titleOf(page), vscode.ViewColumn.Active, {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media'), web],
      });
      this.panel.iconPath = {
        light: vscode.Uri.joinPath(this.context.extensionUri, 'images', 'tab-light.svg'),
        dark: vscode.Uri.joinPath(this.context.extensionUri, 'images', 'tab-dark.svg'),
      };
      this.panel.onDidDispose(() => { this.panel = undefined; });
      this.panel.webview.onDidReceiveMessage((m) => void this.answer(m));
    }
    const panel = this.panel;
    let html: string;
    try {
      html = fs.readFileSync(vscode.Uri.joinPath(web, file).fsPath, 'utf8');
    } catch {
      void vscode.window.showWarningMessage(`EDGEdb: the page ${file} is missing from this build of the extension.`);
      return;
    }
    const media = (f: string) => panel.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', f)).toString();
    this.page = page;
    panel.title = titleOf(page);
    panel.webview.html = webPageHtml(html, {
      page,
      cspSource: panel.webview.cspSource,
      webBase: panel.webview.asWebviewUri(web).toString(),
      bridgeScript: media('bridge.js'),
      bridgeStyle: media('bridge.css'),
      hash,
    });
    panel.reveal();
  }

  private async answer(m: { type?: string; [k: string]: unknown }): Promise<void> {
    const panel = this.panel;
    if (!panel) return;
    if (m.type === 'fetch' && typeof m.path === 'string' && typeof m.id === 'number') {
      const body = typeof m.body === 'string' && m.body.length <= MAX_BODY ? m.body : undefined;
      const answer = await client().raw(m.path, { method: m.method === 'POST' ? 'POST' : 'GET', body, contentType: typeof m.contentType === 'string' ? m.contentType : undefined });
      void panel.webview.postMessage({ type: 'fetched', id: m.id, ...answer });
    } else if (m.type === 'navigate' && typeof m.page === 'string') {
      this.open(m.page, typeof m.hash === 'string' ? m.hash : '');
    } else if (m.type === 'openPath' && typeof m.path === 'string') {
      await openPath(m.path);
    } else if (m.type === 'json' && typeof m.path === 'string') {
      // A raw JSON link (Key JSON, Table JSON): the answer in an editor, as the website opens it in a tab.
      const answer = await client().raw(m.path);
      let content = answer.body;
      try { content = JSON.stringify(JSON.parse(answer.body), null, 2); } catch { /* as it came */ }
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'json', content }), { preview: true, viewColumn: vscode.ViewColumn.Beside });
    } else if (m.type === 'external' && typeof m.url === 'string' && /^https?:\/\//.test(m.url)) {
      // VS Code asks before opening an address it does not trust.
      void vscode.env.openExternal(vscode.Uri.parse(m.url));
    } else if (m.type) {
      log.appendLine(`Web tab: ignored a ${String(m.type)} message`);
    }
  }
}
