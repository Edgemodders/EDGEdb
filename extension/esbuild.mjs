// Bundles the extension (CommonJS, VS Code's module loader) and its VS Code-free core on its own (for the tests).
// Copies the icons from the brand sources and EDGEweb's filled magnifier. `node esbuild.mjs --watch` rebuilds on change.
import * as esbuild from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';

const watch = process.argv.includes('--watch');

const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node20', sourcemap: true, logLevel: 'info' };
const extension = { ...common, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js', external: ['vscode'] };
const core = { ...common, entryPoints: ['src/core/index.ts'], outfile: 'dist/core.js' };
// The MCP server (DB5): its own process, bundling the core and the MCP SDK.
const mcp = { ...common, entryPoints: ['src/mcp.ts'], outfile: 'dist/mcp.js', minify: true };

fs.mkdirSync('images', { recursive: true });
fs.copyFileSync('../tools/brand/activity.svg', 'images/activity.svg');
fs.copyFileSync('../docs/assets/brand/icon.png', 'images/icon.png');
// An editor tab's icon is drawn as it is, without the activity bar's colouring: a coloured pair instead, HUD yellow
// on dark themes and near-black on light (as EDGEmods' extension, after EDGEweb's run of 2026-12-28).
const activity = fs.readFileSync('../tools/brand/activity.svg', 'utf8');
fs.writeFileSync('images/tab-dark.svg', activity.replace('stroke="currentColor"', 'stroke="#fcee0a"'));
fs.writeFileSync('images/tab-light.svg', activity.replace('stroke="currentColor"', 'stroke="#08090d"'));

// The web version's pages (../web, made by tools/sync-web.mjs), copied for the tabs of DB5 (src/webPanel.ts): the
// same files the site serves, so both show the same pictures. Only the names the API would serve, as it does.
fs.rmSync('web', { recursive: true, force: true });
fs.mkdirSync('web', { recursive: true });
for (const f of fs.readdirSync('../web')) {
  if (/^[a-z0-9][a-z0-9._-]*\.(html|js|css|png)$/i.test(f)) fs.copyFileSync(path.join('../web', f), path.join('web', f));
}

if (watch) {
  const contexts = await Promise.all([esbuild.context(extension), esbuild.context(core), esbuild.context(mcp)]);
  await Promise.all(contexts.map((c) => c.watch()));
} else {
  const [ext, , server] = await Promise.all([esbuild.build({ ...extension, metafile: true }), esbuild.build(core), esbuild.build({ ...mcp, metafile: true })]);
  writeNotices([ext.metafile, server.metafile]);
}

/** ThirdPartyNotices.txt: the license of every npm package bundled into what the .vsix ships. Rewritten each build. */
function writeNotices(metafiles) {
  const pkgs = new Map();
  for (const m of metafiles) {
    for (const input of Object.keys(m.inputs)) {
      const hit = /^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input.replaceAll('\\', '/'));
      if (hit) pkgs.set(hit[2], hit[1]);
    }
  }
  const parts = ['The EDGEdb extension includes third-party software. Their notices follow.'];
  for (const [name, dir] of [...pkgs].sort(([a], [b]) => a.localeCompare(b))) {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
    const text = file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : `License: ${meta.license ?? 'see the package'}`;
    parts.push(`${name} ${meta.version}\n\n${text}`);
  }
  if (parts.length === 1) parts.push('None: the extension bundles no third-party packages.');
  fs.writeFileSync('ThirdPartyNotices.txt', parts.join(`\n\n${'-'.repeat(78)}\n\n`) + '\n');
}
