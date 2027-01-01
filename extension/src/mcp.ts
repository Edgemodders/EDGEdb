// EDGEdb's MCP server (DB5): the extension's questions as tools for an assistant, over stdio. VS Code starts it for the
// agents it hosts (1.101 and newer); Claude Code and other clients start it with the line from "EDGEdb: Connect an
// Assistant (MCP)...":
//   node dist/mcp.js                  asks through the EDGEdb extension in VS Code, with its EDGEmods sign-in
//   node dist/mcp.js --url <address>  asks a PC's own EDGEdb API straight (no sign-in), for a developer's PC
// Through VS Code, it reads the extension's broker file and asks it (core/broker.ts): the pass never leaves VS Code.
// It reaches nothing until a tool is called.

import * as path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { askBroker, tools, type BrokerError } from './core/index.js';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : undefined;
};
const direct = flag('url') ?? process.env.EDGEDB_URL;
if (direct && !/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)/.test(direct)) {
  process.stderr.write(`EDGEdb: --url ${direct} is not an https address, or http on this PC.\n`);
  process.exit(2);
}
const version = (() => {
  try {
    return (require(path.join(__dirname, '..', 'package.json')) as { version: string }).version;
  } catch {
    return '0.0.0';
  }
})();

const words = (status: number, body: string): string => {
  try {
    const e = (JSON.parse(body) as { error?: string }).error;
    if (e) return e;
  } catch { /* not JSON */ }
  return status === 401 ? 'Sign in to EDGEmods in VS Code to use EDGEdb.' : `EDGEdb answered HTTP ${status}.`;
};

/** A GET on EDGEdb: straight at a PC's own API, or through the extension, which adds the pass. */
const get: tools.Get = async <T>(p: string): Promise<T> => {
  if (direct) {
    const res = await fetch(`${direct.replace(/\/+$/, '')}${p}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(130_000) }).catch(() => {
      throw new Error(`${direct} did not answer.`);
    });
    const body = await res.text();
    if (!res.ok) throw new Error(words(res.status, body));
    return JSON.parse(body) as T;
  }
  const a = await askBroker<{ status: number; body: string }>('edgedb', 'api', { path: p }, { name: 'EDGEdb' });
  if (a.status < 200 || a.status >= 300) throw new Error(words(a.status, a.body));
  return JSON.parse(a.body) as T;
};

function run(fn: () => Promise<tools.ToolResult>) {
  return async () => {
    try {
      const r = await fn();
      return { content: [{ type: 'text' as const, text: `${r.text}\n\n${JSON.stringify(r.data, null, 2)}` }] };
    } catch (err) {
      return { isError: true, content: [{ type: 'text' as const, text: (err as BrokerError | Error)?.message ?? String(err) }] };
    }
  };
}

const fileArg = z.string().min(3).max(400).describe('A file: its key (depot:123...) or its game path (base\\...\\x.mesh)');
const reads = { readOnlyHint: true, openWorldHint: true };
const server = new McpServer({ name: 'edgedb', version }, { instructions: tools.INSTRUCTIONS });

server.registerTool('edgedb_search', {
  title: 'Search the game files',
  description: "Searches EDGEdb across Cyberpunk 2077's shipped files (game paths), TweakDB records and labels, script names, materials, scenes, world sectors and quest phases, with one word of 3 letters or more (more words narrow it). Each row: its path or name, its key, and what it is in words.",
  inputSchema: {
    query: z.string().min(3).max(200).describe('Words to look for, such as judy_q, katana or prx8'),
    per: z.number().int().min(1).max(50).optional().describe('Rows per kind, 15 by default'),
  },
  annotations: reads,
}, (q) => run(() => tools.search(get, q))());

server.registerTool('edgedb_file', {
  title: 'A file in full',
  description: 'One game file: what it is, where it is stored and how big, why it is missing when it is, the files it uses and the files that use it (the most referenced first, with the totals).',
  inputSchema: { file: fileArg },
  annotations: reads,
}, (q) => run(() => tools.file(get, q))());

server.registerTool('edgedb_neighbourhood', {
  title: "A file's neighbourhood",
  description: 'The files within 1 or 2 references of a file, either way, with how many references each has: what a mesh, entity or appearance pulls in around it.',
  inputSchema: { file: fileArg, depth: z.number().int().min(1).max(2).optional().describe('1 (the default) or 2 references away') },
  annotations: reads,
}, (q) => run(() => tools.neighbourhood(get, q))());

server.registerTool('edgedb_paths', {
  title: 'How two files are linked',
  description: 'The chains of references (up to 4 steps) that link two files, either way: how an entity ends up loading a texture, say.',
  inputSchema: { from: fileArg, to: fileArg, hops: z.number().int().min(1).max(4).optional().describe('At most this many steps, 3 by default') },
  annotations: reads,
}, (q) => run(() => tools.paths(get, q))());

server.registerTool('edgedb_open', {
  title: 'Open a file in its tool',
  description: "Asks VS Code to open a game file in the tool made for it: REDcode's 3D view for a .mesh, EDGEmat for a material setup, EDGEwave for a sound, REDcode's CR2W editor for the rest (read-only). Needs VS Code with the EDGEdb extension. Use it only when the player asked to see the file.",
  inputSchema: { file: fileArg },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, async (q) => {
  try {
    const { key, path: known } = await tools.keyOf(get, q.file);
    const p = known ?? (await get<{ name: string }>(`/api/graph/file/${encodeURIComponent(key)}`)).name;
    if (!p) throw new Error(`EDGEdb knows no game path for ${key}: only a file with a name can be opened.`);
    const a = await askBroker<{ tool?: string }>('edgedb', 'open', { path: p }, { name: 'EDGEdb' });
    return { content: [{ type: 'text' as const, text: `Asked VS Code to open ${p}${a.tool ? ` in ${a.tool}` : ''}. It shows there, not here.` }] };
  } catch (err) {
    return { isError: true, content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }] };
  }
});

void server.connect(new StdioServerTransport());
