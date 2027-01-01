// Opening a game file in its tool (docs/open-in-tools.md, DB6a): runs what core/opens.ts picks, through REDcode's API
// or the tool's command, and says in words when a tool is missing. A TweakDB record goes to REDcode's Open In...,
// which lists the tools that claim it. Nothing here imports another extension's code.

import * as vscode from 'vscode';
import { argFor, claimsRecords, gamePath, openersFor, REDCODE, type Opener, type Openers } from './core/index.js';
import { log } from './host.js';

const base = (path: string): string => path.split(/[\\/]/).pop() ?? path;

function installed() {
  return vscode.extensions.all.map((e) => ({ id: e.id, packageJSON: e.packageJSON as unknown }));
}

/** The tools for a game path, right now. */
export function toolsFor(path: string): Openers {
  return openersFor(path, installed(), (m) => log.appendLine(`Open in a tool: ${m}`));
}

/** What a file's tab shows: the main button's words, and how many other tools there are. */
export function openSummary(path: string | undefined): { main?: string; others: number; noRedcode: boolean } {
  if (!path) return { others: 0, noRedcode: false };
  const t = toolsFor(path);
  return { main: t.available[0]?.label, others: Math.max(0, t.available.length - 1), noRedcode: t.noRedcode };
}

async function redcodeApi(): Promise<Record<string, unknown> | undefined> {
  const ext = vscode.extensions.getExtension<Record<string, unknown>>(REDCODE);
  if (!ext) return undefined;
  const api = ext.isActive ? ext.exports : await ext.activate().then((a) => a, () => undefined);
  return api && api.apiVersion === 1 ? api : undefined;
}

/** Runs one tool on a game path; a failure is said in words. */
export async function run(o: Opener, path: string): Promise<void> {
  const p = gamePath(path);
  try {
    if ('api' in o.how) {
      const api = await redcodeApi();
      if (!api) throw new Error('REDcode did not start: it needs its game folder set (REDcode: Set Game Folder).');
      const member = typeof api[o.how.api] === 'function' ? o.how.api : 'openFile';
      if (typeof api[member] !== 'function') throw new Error('this REDcode is too old to open game files by path: update it.');
      await (api[member] as (path: string) => Promise<unknown>).call(api, p);
    } else {
      await vscode.commands.executeCommand(o.how.command, argFor(o, p));
    }
    log.appendLine(`Opened ${p} with ${o.label}`);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    log.appendLine(`${o.label} on ${p}: ${why}`);
    void vscode.window.showWarningMessage(`${o.tool} could not open ${base(p)}: ${why}`);
  }
}

/** Opens a tool's page in VS Code's Extensions view; installing is the player's own click there. */
export async function getTool(extension: string): Promise<void> {
  await vscode.commands.executeCommand('extension.open', extension);
}

/** No tool for it: REDcode is missing, which opens every game file. */
async function sayNoRedcode(path: string): Promise<void> {
  const pick = await vscode.window.showInformationMessage(`Opening a game file such as ${base(path)} needs REDcode, which reads your game's files.`, 'Get REDcode');
  if (pick) await getTool(REDCODE);
}

/** Opens a game path in its main tool, or with `pick`, in the tool the player picks (Open In...). */
export async function openPath(path: string | undefined, pick = false): Promise<void> {
  const p = gamePath(path ?? '');
  if (!p) return;
  const t = toolsFor(p);
  if (!pick) {
    if (t.available[0]) return run(t.available[0], p);
    return sayNoRedcode(p);
  }
  type Item = vscode.QuickPickItem & { run?: Opener; get?: string };
  const items: Item[] = [
    ...t.available.map((o): Item => ({ label: o.label, description: o === t.available[0] ? 'the main tool for it' : undefined, run: o })),
    ...t.missing.map((o): Item => ({ label: `$(extensions) Get ${o.tool}...`, description: o.what, get: o.extension })),
    ...(t.noRedcode ? [{ label: '$(extensions) Get REDcode...', description: 'REDcode opens every game file', get: REDCODE } as Item] : []),
  ];
  const chosen = await vscode.window.showQuickPick(items, { title: `Open ${base(p)} in...`, placeHolder: p });
  if (chosen?.run) await run(chosen.run, p);
  else if (chosen?.get) await getTool(chosen.get);
}

/** A TweakDB record: REDcode's Open In..., which lists every tool that claims it. */
export async function openRecord(record: string | undefined): Promise<void> {
  const r = String(record ?? '').trim();
  if (!r) return;
  if (!vscode.extensions.getExtension(REDCODE)) {
    const pick = await vscode.window.showInformationMessage(`Opening the record ${r} needs REDcode, which reads the game's TweakDB.`, 'Get REDcode');
    if (pick) await getTool(REDCODE);
    return;
  }
  try {
    // With no other tool claiming records, REDcode's Open In... is a list of one ("Open Record"): open the record at
    // once instead (EDGEweb's run of test 3, step 9, 2027-01-01).
    await vscode.commands.executeCommand(claimsRecords(installed()) ? 'redcode.openTweakRecordIn' : 'redcode.openTweakRecord', r);
  } catch (err) {
    void vscode.window.showWarningMessage(`REDcode could not open ${r}: ${err instanceof Error ? err.message : err}`);
  }
}

/** A command's argument: a game path, or a webview's right-click context with one. */
export function pathArg(arg: unknown): string | undefined {
  if (typeof arg === 'string') return arg;
  const a = arg as { path?: unknown } | undefined;
  return typeof a?.path === 'string' ? a.path : undefined;
}

export function recordArg(arg: unknown): string | undefined {
  if (typeof arg === 'string') return arg;
  const a = arg as { record?: unknown } | undefined;
  return typeof a?.record === 'string' ? a.record : undefined;
}
