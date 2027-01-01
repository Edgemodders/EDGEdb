// What the extension's parts share: the sign-in through EDGEmods, EDGEdb's address, the API client, the log, and a
// failed call in words.

import * as vscode from 'vscode';
import { EdgedbClient, EdgedbError, edgedbBase } from './core/index.js';

const EDGEMODS = 'edgemodders.edgemods';
export const log = vscode.window.createOutputChannel('EDGEdb');

/** The pass VS Code has, or after asking the player when `ask`; undefined without it. */
export async function pass(ask: boolean): Promise<string | undefined> {
  if (!vscode.extensions.getExtension(EDGEMODS)) {
    if (ask) {
      const pick = await vscode.window.showInformationMessage('EDGEdb signs in through the EDGEmods extension: your EDGEmods account, nothing new to make.', 'Install EDGEmods');
      if (pick) await vscode.commands.executeCommand('workbench.extensions.installExtension', EDGEMODS);
    }
    return undefined;
  }
  try {
    const session = await vscode.authentication.getSession('edgemods', ['edgedb'], ask ? { createIfNone: true } : { silent: true });
    return session?.accessToken || undefined;
  } catch (err) {
    log.appendLine(`Sign-in: ${err instanceof Error ? err.message : err}`);
    if (ask) void vscode.window.showWarningMessage(`EDGEdb could not sign in: ${err instanceof Error ? err.message : err}`);
    return undefined;
  }
}

/** EDGEdb's address: `edgedb.url`, or the EDGEmods site's /edgedb. */
export function base(): string {
  const own = vscode.workspace.getConfiguration('edgedb').get<string>('url')?.trim();
  if (own) return own;
  const site = vscode.workspace.getConfiguration('edgemods').get<string>('site')?.trim() || 'https://edgemods.ai';
  return edgedbBase(site);
}

export function client(): EdgedbClient {
  return new EdgedbClient({ base: base(), pass: () => pass(false), signIn: () => pass(true) });
}

/** Words for a failed call. */
export function sayError(err: unknown): string {
  if (err instanceof EdgedbError) return err.message;
  return `Something went wrong: ${err instanceof Error ? err.message : String(err)}`;
}

/** A webview page: scripts only from media/ with a nonce, styles from media/, no other address. */
export function page(webview: vscode.Webview, extensionUri: vscode.Uri, o: { title: string; script: string; body: string }): string {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const media = (f: string) => webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', f));
  const csp = [`default-src 'none'`, `style-src ${webview.cspSource}`, `img-src ${webview.cspSource} data:`, `font-src ${webview.cspSource}`, `script-src 'nonce-${nonce}'`].join('; ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${o.title}</title><link rel="stylesheet" href="${media('edgedb.css')}"></head>
<body>${o.body}<script nonce="${nonce}" src="${media(o.script)}"></script></body></html>`;
}
