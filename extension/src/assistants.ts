// Assistants (DB5): EDGEdb's MCP server (src/mcp.ts) for the agents VS Code hosts and for Claude Code, Claude Desktop
// and the others, and the broker it asks through (core/broker.ts), which answers with the sign-in this extension holds.
// "EDGEdb: Connect an Assistant (MCP)..." is every EDGE tool's pattern (EDGEmods' extension.ts connectAssistant, with
// core/connect.ts copied from it).

import { exec, execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import { addLine, connect, findAssistants, SERVER, startBroker, stateOf, titled, withCommands, type Assistant, type Run, type Runner } from './core/index.js';
import { client, log } from './host.js';
import { openPath, toolsFor } from './opens.js';

/** The server's file and its arguments: `--url` only when `edgedb.url` points at a PC's own API. */
function mcpArgs(context: vscode.ExtensionContext): string[] {
  const own = vscode.workspace.getConfiguration('edgedb').get<string>('url')?.trim();
  return [vscode.Uri.joinPath(context.extensionUri, 'dist', 'mcp.js').fsPath, ...(own ? ['--url', own] : [])];
}

/** Starts the broker: `api` passes a GET on EDGEdb with the pass; `open` opens a game path in its tool. */
export async function startAssistants(context: vscode.ExtensionContext): Promise<void> {
  try {
    const broker = await startBroker({
      tool: 'edgedb',
      log: (l) => log.appendLine(l),
      handle: async (action, body) => {
        if (action === 'api' && typeof body.path === 'string') {
          // GET only: the server's tools only read.
          const answer = await client().raw(body.path);
          return { status: 200, json: answer };
        }
        if (action === 'open' && typeof body.path === 'string') {
          const main = toolsFor(body.path).available[0];
          log.appendLine(`An assistant asked to open ${body.path}`);
          void openPath(body.path);
          return { status: 200, json: { tool: main?.tool } };
        }
        return { status: 404, json: { error: 'No such action.' } };
      },
    });
    context.subscriptions.push({ dispose: broker.close });
  } catch (err) {
    log.appendLine(`The assistants' broker did not start: ${err instanceof Error ? err.message : err}`);
  }
  context.subscriptions.push(...registerMcp(context));
}

/**
 * Registers the server with VS Code's own MCP support (1.101 and newer), so the agents VS Code hosts see EDGEdb's tools
 * with no setup; VS Code's own binary runs it as Node. Older VS Code: nothing. As EDGEmods and EDGEdeck do.
 */
function registerMcp(context: vscode.ExtensionContext): vscode.Disposable[] {
  const lm = (vscode as unknown as { lm?: { registerMcpServerDefinitionProvider?: (id: string, p: unknown) => vscode.Disposable } }).lm;
  const Def = (vscode as unknown as { McpStdioServerDefinition?: new (label: string, command: string, args: string[], env: Record<string, string>, version?: string) => unknown }).McpStdioServerDefinition;
  if (!lm?.registerMcpServerDefinitionProvider || !Def) return [];
  const changed = new vscode.EventEmitter<void>();
  const version = String((context.extension.packageJSON as { version?: string }).version ?? '0.0.0');
  return [
    changed,
    lm.registerMcpServerDefinitionProvider('edgedb.mcp', {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: () => [new Def('EDGEdb', process.execPath, mcpArgs(context), { ELECTRON_RUN_AS_NODE: '1' }, version)],
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('edgedb.url')) changed.fire();
    }),
  ];
}

/** Node 20 or later on the PATH, for an assistant to run the server with; else VS Code's own binary as Node. */
function serverRunner(): Promise<Runner> {
  return new Promise((resolve) => {
    execFile('node', ['--version'], { windowsHide: true, timeout: 10000 }, (err, out) => {
      const major = Number(/^v(\d+)/.exec(String(out).trim())?.[1] ?? 0);
      resolve(!err && major >= 20 ? { command: 'node', env: {} } : { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } });
    });
  });
}

/**
 * "EDGEdb: Connect an Assistant (MCP)...": a "Connect ..." row for each assistant found on the PC, a "Copy the ..."
 * row for each, then the rows for any MCP client, last. EDGEDB_CONNECT_HOME points it at a scratch home, for tests.
 */
export async function connectAssistant(context: vscode.ExtensionContext): Promise<void> {
  const args = mcpArgs(context);
  const file = args[0];
  const home = process.env.EDGEDB_CONNECT_HOME || homedir();
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const plain: Run = (line, cwd) =>
    new Promise((resolve) => exec(line, { windowsHide: true, timeout: 60000, ...(cwd ? { cwd } : {}) }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}${stderr}`.trim() })));
  const shell = await withCommands(home, plain);
  const [run, found] = await Promise.all([serverRunner(), findAssistants(home, shell, folder)]);
  const editorsNode = run.command === process.execPath;
  const editorMcp = !!(vscode as unknown as { lm?: { registerMcpServerDefinitionProvider?: unknown } }).lm?.registerMcpServerDefinitionProvider;
  const chatOn = editorMcp && vscode.workspace.getConfiguration('chat').get<boolean>('disableAIFeatures') !== true;
  const inEditor = chatOn ? "VS Code's own chat already sees EDGEdb's tools. For any other assistant, pick one below." : "Pick how to connect an assistant to EDGEdb's tools.";
  type Row = vscode.QuickPickItem & { act: 'connect' | 'copy' | 'json' | 'reveal'; who?: Assistant };
  const rows: Row[] = [
    ...found.map((a): Row => ({
      label: `$(plug) Connect ${a.name}`,
      description: stateOf(a),
      detail: a.connected.plugin && (a.connected.user || a.connected.here)
        ? "Every tool runs twice. Pick it for the line that removes EDGEdb's own entry, leaving the plugin's."
        : a.connected.plugin
        ? `Nothing to do: the plugin brings EDGEdb's tools to ${a.name}. A second registration would run every tool twice.`
        : a.config
        ? `Writes EDGEdb's entry into ${a.config}, after keeping a copy of the file beside it. Every other entry stays.`
        : `Registers EDGEdb for every ${a.name} session, replacing an older registration. Then start a new ${a.name} session.`,
      act: 'connect', who: a,
    })),
    ...found.filter((a) => !a.connected.plugin).map((a): Row => a.config
      ? { label: `$(json) Copy the ${a.name} entry`, description: 'to add it yourself', detail: `The same entry, to paste into ${basename(a.config)}.`, act: 'copy', who: a }
      : { label: `$(terminal) Copy the ${a.name} command`, description: 'to run it yourself', detail: 'The same registration, as one line to paste in a terminal.', act: 'copy', who: a }),
    { label: '$(json) Copy a JSON entry', description: 'for other MCP clients', detail: "The server entry for a client's MCP settings file.", act: 'json' },
    { label: '$(file) Reveal the server file', description: file, detail: 'Any MCP client can run it with Node 20 or later: node mcp.js. It asks EDGEdb through VS Code, so keep VS Code open.', act: 'reveal' },
  ];
  const picked = await vscode.window.showQuickPick(rows, { title: 'EDGEdb: Connect an Assistant (MCP)', placeHolder: inEditor });
  if (!picked) return;
  const node = editorsNode ? " It runs with VS Code's own Node, since Node 20 or later isn't on the PATH: connect again if VS Code moves." : '';
  const moves = " Connect again after the EDGEdb extension updates: its server moves with it. It asks EDGEdb through VS Code, so keep VS Code open.";

  if (picked.act === 'reveal') {
    await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(file));
    return;
  }
  if (picked.act === 'json') {
    await vscode.env.clipboard.writeText(JSON.stringify({ [SERVER]: { command: run.command, args, ...(Object.keys(run.env).length ? { env: run.env } : {}) } }, null, 2));
    void vscode.window.showInformationMessage(`Copied the JSON entry for EDGEdb's server.${node}${moves}`);
    return;
  }
  const a = picked.who!;
  const line = addLine(a.id, run, args);
  if (picked.act === 'copy') {
    await vscode.env.clipboard.writeText(line);
    void vscode.window.showInformationMessage(a.config ? `Copied. Add it to ${a.config}, then start ${a.name} again.${node}${moves}` : `Copied. Paste it in a terminal, then start a new ${a.name} session.${node}${moves}`);
    log.appendLine(`MCP: ${line}`);
    return;
  }
  log.appendLine(a.config ? `MCP: EDGEdb's entry for ${a.config}` : `MCP: ${line}`);
  const result = await connect(a, shell, run, args, folder);
  if (result.removed.length) log.appendLine(`MCP: removed EDGEdb's earlier registration with ${a.name} (${result.removed.join(', ')})`);
  log.appendLine(`MCP: ${result.said}`);
  if (result.ok) {
    void vscode.window.showInformationMessage(`${result.said}${node}${moves}`);
    return;
  }
  if (a.connected.plugin) {
    if (!result.copy) {
      void vscode.window.showInformationMessage(result.said);
      return;
    }
    if ((await vscode.window.showWarningMessage(titled(result.said), 'Copy the Remove Command')) === 'Copy the Remove Command') await vscode.env.clipboard.writeText(result.copy);
    return;
  }
  const copyIt = a.config ? 'Copy the Entry' : 'Copy the Command';
  const choice = await vscode.window.showWarningMessage(titled(result.said), copyIt, 'Show Log');
  if (choice === copyIt) await vscode.env.clipboard.writeText(result.copy ?? line);
  if (choice === 'Show Log') log.show();
}
