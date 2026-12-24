// How EDGEdb matches words, the same for the search and every filter: spaces, underscores, hyphens and camelCase
// split words; every word must appear (as a substring, case ignored); a row holding the whole phrase ranks first.
// A typed % or _ matches itself. Only parameters reach SQL; column expressions come from this code, never from a
// request.

export const MAX_TERM = 200;
export const MAX_WORDS = 8;

/** LIKE's own characters, escaped with '!'. */
export const likeEscape = (s: string): string => s.replace(/[!%_]/g, '!$&');
export const contains = (s: string): string => `%${likeEscape(s)}%`;

export interface Words {
  /** Lower-case words, each once, at most MAX_WORDS. */
  words: string[];
  /** The whole phrase as a LIKE pattern, for ranking. */
  phrase: string;
}

export function splitWords(term: string): Words {
  const raw = String(term ?? '').trim().slice(0, MAX_TERM);
  const norm = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim();
  let words = [...new Set(norm.split(' ').filter(Boolean))];
  if (!words.length && raw) words = [raw.toLowerCase()];
  words = words.slice(0, MAX_WORDS);
  return { words, phrase: contains(words.join(' ')) };
}

/** The same normalisation in SQL, for ranking by the whole phrase. `col` is a column expression from this code. */
export function normSql(col: string): string {
  return `replace(replace(lower(regexp_replace(coalesce(${col}, ''), '(?<=[a-z0-9])(?=[A-Z])', ' ', 'g')), '_', ' '), '-', ' ')`;
}

/**
 * Every word in `col`: pushes one parameter per word onto `params` and returns the ANDed condition. `col` is a
 * column expression from this code.
 */
export function everyWord(col: string, words: string[], params: unknown[]): string {
  if (!words.length) return 'TRUE';
  return words.map((w) => {
    params.push(contains(w));
    return `lower(${col}) LIKE $${params.length} ESCAPE '!'`;
  }).join(' AND ');
}

/** Every word in any of `cols` (each word may be in a different one). */
export function everyWordAnyOf(cols: string[], words: string[], params: unknown[]): string {
  if (!words.length) return 'TRUE';
  return words.map((w) => {
    params.push(contains(w));
    const n = params.length;
    return '(' + cols.map((c) => `lower(${c}) LIKE $${n} ESCAPE '!'`).join(' OR ') + ')';
  }).join(' AND ');
}
