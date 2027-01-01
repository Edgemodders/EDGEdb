// Prints the release notes for one version of the extension from its section of extension/CHANGELOG.md. The Release
// workflow uses it for the GitHub release, and stops when the version has no section (EDGEfx's tools/release-notes.mjs
// is the model; EDGEdb has no Nexus page, the owner's choice of 2027-01-01).
//
//   node tools/release-notes.mjs [version] [--out <file>]      the version defaults to extension/package.json's
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args.splice(outAt, 2)[1] : null;
const version = args.find((a) => !a.startsWith('--')) ?? JSON.parse(fs.readFileSync(path.join(root, 'extension', 'package.json'), 'utf8')).version;
const lines = fs.readFileSync(path.join(root, 'extension', 'CHANGELOG.md'), 'utf8').split(/\r?\n/);

// "## 0.1.0" or "## 0.1.0 (2027-01-10)"
const heading = new RegExp(`^## ${version.replace(/\./g, '\\.')}(\\s|$)`);
const start = lines.findIndex((line) => heading.test(line));
if (start < 0) {
  console.error(`extension/CHANGELOG.md has no section for ${version}: rename Unreleased to "## ${version} (date)" first`);
  process.exit(1);
}
let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
if (end < 0) end = lines.length;
const section = lines.slice(start + 1, end).join('\n').trim();
if (!section) {
  console.error(`extension/CHANGELOG.md: the section for ${version} is empty`);
  process.exit(1);
}
const notes = `${section}

**Install:** from the VS Code Marketplace or Open VSX (search for EDGEdb), or the \`.vsix\` below with Extensions > ... > Install from VSIX... It signs in through the EDGEmods extension. Docs: https://edgemodders.github.io/EDGEdb/ (changelog: https://github.com/Edgemodders/EDGEdb/blob/main/extension/CHANGELOG.md)
`;
if (out) fs.writeFileSync(out, notes);
else process.stdout.write(notes);
