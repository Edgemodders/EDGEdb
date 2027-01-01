// A file's tab (media/file.js): what the file is in plain words, what it uses and what uses it (each a link to that
// file's tab), its explanation when it is missing, and every raw value one click away. One tab per key; asking again
// brings it to the front.

import * as vscode from 'vscode';
import { EdgedbError, fileWords } from './core/index.js';
import { client, page, pass, sayError } from './host.js';
import { getTool, openPath, openSummary } from './opens.js';
import { REDCODE } from './core/index.js';

export class FilePanels {
  private readonly open_ = new Map<string, vscode.WebviewPanel>();

  /** `explorer`: opens a key's page in the web version's explorer tab (DB5). */
  constructor(private readonly context: vscode.ExtensionContext, private readonly explorer?: (key: string) => void) {}

  open(key: string): void {
    const had = this.open_.get(key);
    if (had) {
      had.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('edgedb.file', key, vscode.ViewColumn.Active, {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    });
    panel.iconPath = {
      light: vscode.Uri.joinPath(this.context.extensionUri, 'images', 'tab-light.svg'),
      dark: vscode.Uri.joinPath(this.context.extensionUri, 'images', 'tab-dark.svg'),
    };
    this.open_.set(key, panel);
    panel.onDidDispose(() => this.open_.delete(key));
    panel.webview.html = page(panel.webview, this.context.extensionUri, {
      title: 'EDGEdb',
      script: 'file.js',
      body: `<main class="file"><p class="note" id="message" role="status">Looking it up...</p><button type="button" class="btn go" id="signIn" hidden>Sign in through EDGEmods</button><div id="content"></div></main>`,
    });
    panel.webview.onDidReceiveMessage(async (m) => {
      if (m?.type === 'open' && typeof m.key === 'string') this.open(m.key);
      // Its game path in its tool (opens.ts): the main one, or Open In...; Get REDcode when it is missing.
      else if (m?.type === 'openPath' && typeof m.path === 'string') void openPath(m.path, m.pick === true);
      else if (m?.type === 'getRedcode') void getTool(REDCODE);
      else if (m?.type === 'explorer') this.explorer?.(key);
      else if (m?.type === 'signIn') {
        if (await pass(true)) void this.load(key, panel);
      } else if (m?.type === 'ready') void this.load(key, panel);
    });
  }

  private async load(key: string, panel: vscode.WebviewPanel): Promise<void> {
    try {
      const c = client();
      const [file, raw] = await Promise.all([c.file(key).catch((err) => (err instanceof EdgedbError && err.status === 404 ? null : Promise.reject(err))), c.key(key)]);
      const words = fileWords(file, key);
      panel.title = words.title;
      void panel.webview.postMessage({ type: 'file', key, words, raw: raw.sections, opens: openSummary(words.path) });
    } catch (err) {
      void panel.webview.postMessage({ type: 'say', text: sayError(err), signIn: err instanceof EdgedbError && err.signIn });
    }
  }
}
