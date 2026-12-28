#!/usr/bin/env node
// Downloads one database backup from the team member's GitHub release (jjsr420/EDGEdb) and checks it: the release's
// own list of parts and SHA-256 values (pg/release-assets.json at the release's tag), each part, then the whole file.
// Writes only into --dest, a folder that must be empty or hold this download's own files. Node 20 or newer, no
// packages. Used on the server by docs/install-database.md, Part A.
//
//   node deploy/fetch-release.mjs --tag recovery-v1 --dest /var/tmp/edgedb-load
//   node deploy/fetch-release.mjs --tag recovery-v1 --dest DIR --list     (only says what it would fetch)
//
// A part already fetched and matching its SHA-256 is kept, so a second run picks up where the first stopped.

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const REPO = 'jjsr420/EDGEdb';
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const tag = flag('tag');
const dest = flag('dest');
const listOnly = args.includes('--list');
// A refusal ends the run by an error, not process.exit: Node on Windows can crash in exit while a download's
// connection is still open.
class Stop extends Error {}
const die = (why) => {
  throw new Stop(why);
};

main().catch((err) => {
  console.error(`fetch-release: ${err instanceof Stop ? err.message : err instanceof Error ? err.stack : err}`);
  process.exitCode = 1;
});

async function main() {
if (!tag || !/^[A-Za-z0-9._-]{1,64}$/.test(tag)) die('give --tag, such as recovery-v1');
if (!dest) die('give --dest, a folder for the download');

const assetsUrl = `https://raw.githubusercontent.com/${REPO}/${tag}/pg/release-assets.json`;
const res = await fetch(assetsUrl);
if (!res.ok) die(`${assetsUrl} answered ${res.status}`);
const assets = await res.json();
if (assets.tag !== tag) die(`the asset list is for "${assets.tag}", not "${tag}"`);
const backup = assets.files?.backup;
const hex = /^[0-9a-f]{64}$/;
if (!backup || !/^[A-Za-z0-9._-]+$/.test(backup.name) || !hex.test(backup.sha256) || !Array.isArray(backup.parts) || !backup.parts.length) die('the asset list has no usable backup entry');
for (const p of backup.parts) if (!/^[A-Za-z0-9._-]+$/.test(p.name) || !hex.test(p.sha256) || !Number.isSafeInteger(p.bytes)) die(`a part in the list is not usable: ${JSON.stringify(p).slice(0, 120)}`);
const total = backup.parts.reduce((n, p) => n + p.bytes, 0);
if (total !== backup.bytes) die(`the parts add up to ${total} bytes, the list says ${backup.bytes}`);
console.log(`${tag}: ${backup.name}, ${backup.bytes.toLocaleString('en')} bytes in ${backup.parts.length} parts, SHA-256 ${backup.sha256}`);
if (listOnly) return;

mkdirSync(dest, { recursive: true });
const own = new Set([backup.name, ...backup.parts.map((p) => p.name), `${backup.name}.part`]);
const strangers = readdirSync(dest).filter((f) => !own.has(f));
if (strangers.length) die(`${dest} holds other files (${strangers.slice(0, 3).join(', ')}); use an empty folder`);

const sha = async (file) => {
  const h = createHash('sha256');
  await pipeline(createReadStream(file), h);
  return h.digest('hex');
};
const target = join(dest, backup.name);
if (existsSync(target) && (await sha(target)) === backup.sha256) {
  console.log(`${target} is there already and matches.`);
  return;
}

for (const [i, p] of backup.parts.entries()) {
  const file = join(dest, p.name);
  if (existsSync(file) && statSync(file).size === p.bytes && (await sha(file)) === p.sha256) {
    console.log(`part ${i + 1}/${backup.parts.length} kept (${p.name})`);
    continue;
  }
  const url = `https://github.com/${REPO}/releases/download/${tag}/${p.name}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { redirect: 'follow' });
      if (!r.ok || !r.body) throw new Error(`answered ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(file));
      const got = await sha(file);
      if (got !== p.sha256) throw new Error(`SHA-256 ${got.slice(0, 16)}… is not the list's`);
      break;
    } catch (err) {
      rmSync(file, { force: true });
      if (attempt >= 3) die(`${p.name}: ${err instanceof Error ? err.message : err}`);
      console.log(`${p.name}: ${err instanceof Error ? err.message : err}; trying again`);
    }
  }
  console.log(`part ${i + 1}/${backup.parts.length} fetched and checked (${p.name})`);
}

// Join the parts, check the whole, then put it in place and drop the parts.
const partial = join(dest, `${backup.name}.part`);
rmSync(partial, { force: true });
const out = createWriteStream(partial);
for (const p of backup.parts) {
  for await (const chunk of createReadStream(join(dest, p.name))) {
    if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve));
  }
}
await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
const whole = await sha(partial);
if (whole !== backup.sha256) die(`the joined file's SHA-256 ${whole} is not the list's ${backup.sha256}; the parts stay for a look`);
renameSync(partial, target);
for (const p of backup.parts) rmSync(join(dest, p.name), { force: true });
console.log(`${target}: ${backup.bytes.toLocaleString('en')} bytes, SHA-256 ${whole}, as the release says.`);
}
