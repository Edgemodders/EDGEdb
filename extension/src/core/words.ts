// EDGEdb's answers in plain words: what each search section is, and one line per row (a title, a detail and, where
// the row is a file, its key so it opens in a tab). Raw values stay one click away, in a file's tab.

export interface Row {
  title: string;
  detail: string;
  /** A depot key (depot:123...) when the row is a file: it opens in a tab. */
  key?: string;
  /** The file's game path, when known: it opens in its tool (core/opens.ts). */
  path?: string;
  /** A TweakDB record's name, for a record row: REDcode's Open In... opens it. */
  record?: string;
}

export interface Group {
  section: string;
  label: string;
  rows: Row[];
  more: boolean;
  unavailable: boolean;
}

export const SECTION_LABELS: Record<string, string> = {
  names: 'Files',
  records: 'TweakDB records',
  labels: 'TweakDB labels',
  scripts: 'Script names and text',
  materials: 'Materials, looks and parts',
  classifications: 'Missing or unexplained files',
  scenes: 'Scenes',
  world_sectors: 'World sectors',
  quest_resources: 'Quest phases',
  documents: 'Planning documents',
};

const FILE_TYPES: Record<string, string> = {
  mesh: 'a 3D model (mesh)',
  ent: 'an entity template',
  app: 'appearances',
  xbm: 'a texture',
  mi: 'a material instance',
  mt: 'a material template',
  mlsetup: 'a layered material setup',
  mltemplate: 'a material layer',
  mlmask: 'a material mask',
  anims: 'animations',
  rig: 'a skeleton (rig)',
  animgraph: 'an animation graph',
  scene: 'a scene',
  questphase: 'a quest phase',
  quest: 'a quest',
  streamingsector: 'a world sector',
  streamingblock: 'a world block',
  wem: 'a sound',
  bnk: 'a sound bank',
  inkwidget: 'a UI layout',
  inkatlas: 'a UI picture atlas',
  json: 'data (JSON)',
  csv: 'a table (CSV)',
  effect: 'an effect',
  particle: 'particles',
  physicalscene: 'physics',
  workspot: 'a workspot',
  journal: 'journal entries',
};

/** A file's type in words, from its extension: "a 3D model (mesh)", or ".xyz file" for one not listed. */
export function fileType(ext: string): string {
  const e = String(ext ?? '').replace(/^\./, '').toLowerCase();
  if (!e) return 'a file with no name known';
  return FILE_TYPES[e] ?? `a .${e} file`;
}

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const base = (path: string): string => path.split(/[\\/]/).pop() ?? path;
const folder = (path: string): string => {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  return i > 0 ? path.slice(0, i) : '';
};
const extOf = (name: string): string => {
  const b = base(name);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i + 1) : '';
};

/** One search row in words. */
export function rowWords(section: string, r: Record<string, unknown>): Row {
  switch (section) {
    case 'names': {
      const name = text(r.name);
      return { title: base(name) || text(r.k), detail: `${fileType(extOf(name))}${folder(name) ? ` in ${folder(name)}` : ''}`, key: text(r.k) || undefined, path: name || undefined };
    }
    case 'records':
      return { title: text(r.name), detail: `TweakDB ${text(r.kind) || 'record'}`, record: text(r.name) || undefined };
    case 'labels':
      return { title: text(r.name), detail: 'a TweakDB label' };
    case 'scripts':
      return { title: text(r.name), detail: `${r.tbl === 'literal' ? 'text in a script' : `a script ${text(r.kind) || 'name'}`}${text(r.owner) ? `, in ${text(r.owner)}` : ''}` };
    case 'materials':
      return { title: text(r.name), detail: `a ${text(r.tbl) || 'material'}` };
    case 'classifications':
      return { title: text(r.key), detail: [text(r.kind), text(r.snippet)].filter(Boolean).join(': '), key: text(r.key) || undefined };
    case 'scenes':
      return { title: base(text(r.path)), detail: `a scene in ${folder(text(r.path))}`, key: text(r.k) || undefined, path: text(r.path) || undefined };
    case 'world_sectors':
      return { title: base(text(r.path)), detail: `a world sector${text(r.category) ? `, ${text(r.category)}` : ''}${text(r.hit) ? `, holding ${text(r.hit)}` : ''}`, key: text(r.k) || undefined, path: text(r.path) || undefined };
    case 'quest_resources':
      return { title: base(text(r.path)), detail: `a quest phase${text(r.hit) ? `, with ${text(r.hit)}` : ''}`, key: text(r.k) || undefined, path: text(r.path) || undefined };
    case 'documents':
      return { title: text(r.doc), detail: `a planning document${r.bytes ? `, ${Math.round(Number(r.bytes) / 1024)} KB` : ''}` };
    default:
      return { title: Object.values(r).map(text).find(Boolean) ?? '', detail: section };
  }
}

export interface FileWords {
  title: string;
  /** The file's game path, when its name is known: the tab's link and its Open in ... buttons. */
  path?: string;
  /** Short facts in words: what it is, where it is stored, how many names it goes by. */
  facts: string[];
  /** Why it is missing or odd, when EDGEdb has an explanation. */
  explanation?: string;
  uses: Row[];
  usedBy: Row[];
  /** How many files it uses and how many use it, in all (the lists show the biggest few). */
  usesTotal: number;
  usedByTotal: number;
}

interface FileLike {
  key: string;
  name: string;
  names: number;
  ext: string;
  kind: string | null;
  copies: number;
  storedBytes: number;
  classification: { review: string; kind: string | null; dataType: string | null; explanation: string | null } | null;
  out: { others: number; top: { k: string; name: string; ext: string; links: number }[] };
  in: { others: number; top: { k: string; name: string; ext: string; links: number }[] };
}

const size = (bytes: number): string => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} bytes`);

const neighbour = (n: { k: string; name: string; ext: string; links: number }): Row => ({
  title: base(n.name) || n.k,
  detail: `${fileType(n.ext || extOf(n.name))}${n.links > 1 ? `, ${n.links} references` : ''}`,
  key: n.k,
  path: n.name || undefined,
});

/** One file (/api/graph/file/<key>) in words; null when EDGEdb knows nothing about the key. */
export function fileWords(f: FileLike | null, key: string): FileWords {
  if (!f) return { title: key, facts: ['EDGEdb knows nothing about this key in the 2.51 files.'], uses: [], usedBy: [], usesTotal: 0, usedByTotal: 0 };
  const facts: string[] = [];
  facts.push(f.name ? `${fileType(f.ext)}, in ${folder(f.name) || 'the top folder'}` : 'A file whose name is not known, only its key');
  if (f.kind) facts.push(`The game reads it as ${f.kind}`);
  facts.push(f.copies ? `Stored ${f.copies === 1 ? 'once' : `${f.copies} times`} in the game's archives, ${size(f.storedBytes)}` : 'Not stored in the game\'s archives: other files ask for it, but it is not there');
  if (f.names > 1) facts.push(`It goes by ${f.names} names`);
  const c = f.classification;
  const explanation = c ? [c.kind ? `${c.kind}` : '', c.explanation ?? ''].filter(Boolean).join(': ') : undefined;
  return {
    title: f.name ? base(f.name) : key,
    path: f.name || undefined,
    facts,
    explanation: explanation || undefined,
    uses: f.out.top.map(neighbour),
    usedBy: f.in.top.map(neighbour),
    usesTotal: f.out.others,
    usedByTotal: f.in.others,
  };
}

/** A search answer's sections as groups in words, empty ones left out. */
export function groups(sections: { section: string; rows: Record<string, unknown>[]; more?: boolean; unavailable?: boolean }[]): Group[] {
  return sections
    .filter((s) => s.rows.length || s.unavailable)
    .map((s) => ({ section: s.section, label: SECTION_LABELS[s.section] ?? s.section, rows: s.rows.map((r) => rowWords(s.section, r)), more: !!s.more, unavailable: !!s.unavailable }));
}
