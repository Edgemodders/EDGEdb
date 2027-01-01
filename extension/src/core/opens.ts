// Which tools open a game file (docs/open-in-tools.md, DB6a): the EDGE tools that claim its type in their own
// package.json (`edgemodders.opens`, REDcode's contract, with the `files` entries proposed there), and until a tool
// declares, a table of its commands as they are today (read in each tool's code on 2027-01-01). REDcode's CR2W
// editor is always last, as the raw view of any game file. No VS Code here: the host runs what this picks.

/** An installed extension, as vscode.extensions.all gives it. */
export interface ExtensionInfo {
  id: string;
  packageJSON: unknown;
}

/** How an opener is called: a REDcode API member with the game path, or a command with an argument of this shape. */
export type How =
  | { api: 'openFile' | 'openMesh' | 'openAnimation' | 'openSector' }
  | { command: string; arg: 'path' | 'pathObject' | 'meshObject' | 'fileNode' | 'effectObject' };

export interface Opener {
  /** Stable, for tests and a remembered choice: 'edgemat', 'redcode.mesh'. */
  id: string;
  /** The tool's name for people. */
  tool: string;
  /** The extension that does it. */
  extension: string;
  /** File extensions it opens, without the dot; empty for any file. */
  exts: string[];
  /** Of those, the ones it is the first choice for. */
  prefer: string[];
  how: How;
  /** "Open in EDGEmat", "Open in REDcode (3D view)". */
  label: string;
  /** What it opens, in words, for a tool that is not installed: "EDGEwave opens sounds and voice lines". */
  what: string;
  /** True when it came from the tool's own declaration. */
  declared?: boolean;
}

export const REDCODE = 'edgemodders.redcode-cyberpunk';

/** The tools' commands as they are today, until each declares in its package.json. REDcode's CR2W editor is last. */
export const FALLBACK: Opener[] = [
  { id: 'edgemat', tool: 'EDGEmat', extension: 'edgemodders.edgemat', exts: ['mesh', 'mlsetup', 'mltemplate'], prefer: ['mlsetup', 'mltemplate'], how: { command: 'edgemat.openMesh', arg: 'path' }, label: 'Open in EDGEmat', what: 'EDGEmat opens materials and the looks of 3D models' },
  { id: 'edgewave', tool: 'EDGEwave', extension: 'edgemodders.edgewave', exts: ['wem', 'opus'], prefer: ['wem', 'opus'], how: { command: 'edgewave.openSound', arg: 'pathObject' }, label: 'Open in EDGEwave', what: 'EDGEwave opens sounds and voice lines' },
  { id: 'edgefx', tool: 'EDGEfx', extension: 'edgemodders.edgefx', exts: ['effect', 'particle'], prefer: ['effect', 'particle'], how: { command: 'edgefx.openEffect', arg: 'effectObject' }, label: 'Open in EDGEfx', what: 'EDGEfx opens effects' },
  { id: 'edgequest', tool: 'EDGEquest', extension: 'edgemodders.edgequest', exts: ['quest', 'questphase', 'scene'], prefer: ['quest', 'questphase', 'scene'], how: { command: 'edgequest.open', arg: 'path' }, label: 'Open in EDGEquest', what: 'EDGEquest opens quests and scenes in plain words' },
  { id: 'edgeanim', tool: 'EDGEanim', extension: 'edgemodders.edgeanim', exts: ['anims'], prefer: ['anims'], how: { command: 'edgeanim.game.open', arg: 'pathObject' }, label: 'Open in EDGEanim', what: 'EDGEanim opens animations' },
  { id: 'edgefab', tool: 'EDGEfab', extension: 'edgemodders.edgefab', exts: ['mesh'], prefer: [], how: { command: 'edgefab.openInEdgefab', arg: 'meshObject' }, label: 'Open in EDGEfab', what: 'EDGEfab opens 3D models as props' },
  { id: 'redcode.mesh', tool: 'REDcode', extension: REDCODE, exts: ['mesh'], prefer: ['mesh'], how: { api: 'openMesh' }, label: 'Open in REDcode (3D view)', what: 'REDcode opens every game file' },
  { id: 'redcode.anims', tool: 'REDcode', extension: REDCODE, exts: ['anims'], prefer: ['anims'], how: { api: 'openAnimation' }, label: 'Open in REDcode (animations)', what: 'REDcode opens every game file' },
  { id: 'redcode.sector', tool: 'REDcode', extension: REDCODE, exts: ['streamingsector'], prefer: ['streamingsector'], how: { api: 'openSector' }, label: 'Open in REDcode (sector view)', what: 'REDcode opens every game file' },
  { id: 'redcode.audio', tool: 'REDcode', extension: REDCODE, exts: ['wem', 'opus', 'opusinfo'], prefer: ['opusinfo'], how: { command: 'redcode.openAssetInEditor', arg: 'fileNode' }, label: 'Open in REDcode (audio)', what: 'REDcode opens every game file' },
  { id: 'redcode.texture', tool: 'REDcode', extension: REDCODE, exts: ['xbm'], prefer: ['xbm'], how: { command: 'redcode.openTexture', arg: 'fileNode' }, label: 'Open in REDcode (texture)', what: 'REDcode opens every game file' },
  { id: 'redcode.cr2w', tool: 'REDcode', extension: REDCODE, exts: [], prefer: [], how: { api: 'openFile' }, label: 'Open in REDcode (CR2W editor)', what: 'REDcode opens every game file' },
];

const base = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** A game path's extension, lower case, without the dot; '' when it has none. */
export function extOf(path: string): string {
  const b = base(String(path ?? ''));
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i + 1).toLowerCase() : '';
}

/** A game path as the tools take it: backslashes, no leading slash. */
export function gamePath(path: string): string {
  return String(path ?? '').trim().replace(/\//g, '\\').replace(/^\\+/, '');
}

/** The `files` claims of the installed extensions' package.json (the contract proposed to REDcode); others skipped. */
export function readFileClaims(extensions: readonly ExtensionInfo[], skip?: (message: string) => void): Opener[] {
  const out: Opener[] = [];
  for (const ext of extensions) {
    const pkg = ext.packageJSON as { displayName?: unknown; name?: unknown; edgemodders?: { opens?: unknown } } | undefined;
    const opens = pkg?.edgemodders?.opens;
    if (!Array.isArray(opens)) continue;
    const tool = typeof pkg?.displayName === 'string' && pkg.displayName ? pkg.displayName : typeof pkg?.name === 'string' ? pkg.name : ext.id;
    for (const [i, entry] of opens.entries()) {
      const e = entry as { files?: { ext?: unknown; also?: unknown }; command?: unknown; arg?: unknown; label?: unknown } | null;
      if (!e || e.files === undefined) continue; // a tweakdb entry: REDcode's
      const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[a-z0-9_]+$/i.test(x)).map((x) => x.toLowerCase()) : []);
      // ext: the types it is the first choice for; also: types it opens too, after the first choice (EDGEmat's .mesh).
      const prefer = list(e.files?.ext);
      const exts = [...new Set([...prefer, ...list(e.files?.also)])];
      if (typeof e.command !== 'string' || !e.command || !exts.length) {
        skip?.(`${ext.id}: edgemodders.opens[${i}] needs a "command" and "files": { "ext": [...] } (or "also")`);
        continue;
      }
      out.push({
        id: `${ext.id}:${e.command}`, tool, extension: ext.id, exts, prefer,
        how: { command: e.command, arg: e.arg === 'path' ? 'pathObject' : 'path' },
        label: typeof e.label === 'string' && e.label ? e.label : `Open in ${tool}`,
        what: `${tool} opens .${exts.join(', .')} files`, declared: true,
      });
    }
  }
  return out;
}

export interface Openers {
  /** Installed, in order: the first is the main button. */
  available: Opener[];
  /** EDGE tools that would open it but are not installed, one per tool. */
  missing: Opener[];
  /** REDcode is not installed: the raw view of any file needs it. */
  noRedcode: boolean;
}

/**
 * The tools for a game path, in order: those that prefer its type (declared before the table), then the others that
 * open it, then REDcode's CR2W editor. A tool that declares replaces its table rows.
 */
/** REDcode's openers that are views of the CR2W editor's tab. */
const SAME_TAB = new Set(['redcode.mesh', 'redcode.anims', 'redcode.sector']);

/**
 * Whether a tool other than REDcode claims TweakDB records (REDcode's `edgemodders.opens` entries with `tweakdb`).
 * Without one, a record opens straight on REDcode's page; with one, REDcode's Open In... lists them.
 */
export function claimsRecords(extensions: readonly ExtensionInfo[]): boolean {
  return extensions.some((ext) => {
    if (ext.id.toLowerCase() === REDCODE) return false;
    const opens = (ext.packageJSON as { edgemodders?: { opens?: unknown } } | undefined)?.edgemodders?.opens;
    return Array.isArray(opens) && opens.some((o) => o && typeof o === 'object' && 'tweakdb' in o && typeof (o as { command?: unknown }).command === 'string');
  });
}

export function openersFor(path: string, installed: readonly ExtensionInfo[], skip?: (message: string) => void): Openers {
  const ext = extOf(path);
  const ids = new Set(installed.map((e) => e.id.toLowerCase()));
  const declared = readFileClaims(installed, skip);
  const declaring = new Set(declared.map((d) => d.extension.toLowerCase()));
  const all = [...declared, ...FALLBACK.filter((f) => !declaring.has(f.extension.toLowerCase()))];
  const fits = (o: Opener) => (o.exts.length ? o.exts.includes(ext) : true);
  const ranked = [
    ...all.filter((o) => o.exts.length && o.prefer.includes(ext)),
    ...all.filter((o) => o.exts.length && fits(o) && !o.prefer.includes(ext)),
    ...all.filter((o) => !o.exts.length),
  ];
  // REDcode's 3D, animation and sector views are the CR2W editor's own tab, with the tree one click away (its Tree
  // button), so "CR2W editor" beside them opens the same tab and looks like the same choice (EDGEweb's run of test 3,
  // step 5, 2027-01-01): it is left out for those files.
  const ownTab = ranked.some((o) => SAME_TAB.has(o.id) && ids.has(o.extension.toLowerCase()));
  const available = ranked.filter((o) => ids.has(o.extension.toLowerCase()) && !(ownTab && o.id === 'redcode.cr2w'));
  const seen = new Set<string>();
  const missing = ranked.filter((o) => {
    if (ids.has(o.extension.toLowerCase()) || o.extension === REDCODE || seen.has(o.extension)) return false;
    seen.add(o.extension);
    return true;
  });
  return { available, missing, noRedcode: !ids.has(REDCODE) };
}

/** The argument an opener's command takes for a game path. */
export function argFor(o: Opener, path: string): unknown {
  const p = gamePath(path);
  if ('api' in o.how) return p;
  switch (o.how.arg) {
    case 'pathObject': return { path: p };
    case 'meshObject': return { kind: 'mesh', path: p };
    case 'fileNode': return { kind: 'file', file: { name: p } };
    case 'effectObject': return { path: p, name: base(p) };
    default: return p;
  }
}
