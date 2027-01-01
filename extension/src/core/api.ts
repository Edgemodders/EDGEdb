// The EDGEdb API on edgemods.ai (api/, docs/api.md), as the extension and its MCP server call it. On the server the
// API sits behind nginx's sign-in check: a call carries EDGEmods' EDGEdb-only pass as `Authorization: Bearer edb_...`
// (docs/design.md, "Signing in"). A call first goes with the pass VS Code already has, or none; a 401 asks for a sign-in
// once and tries again. A PC's own API, run with EDGEDB_LOCAL_ADMIN, needs no pass at all.

export class EdgedbError extends Error {
  constructor(readonly status: number, message: string, readonly signIn = false) {
    super(message);
  }
}

export interface ClientOptions {
  /** EDGEdb's address, such as https://edgemods.ai/edgedb, or a PC's own API. */
  base: string;
  /** The pass VS Code has now, without asking the player; undefined when there is none. */
  pass?: () => Promise<string | undefined>;
  /** Asks the player to sign in (VS Code's prompt); the new pass, or undefined if they did not. */
  signIn?: () => Promise<string | undefined>;
  fetch?: typeof fetch;
}

export interface SearchSection {
  section: string;
  rows: Record<string, unknown>[];
  more?: boolean;
  unavailable?: boolean;
}

export interface SearchAnswer {
  q: string;
  catalog: string;
  tokens: string[];
  sections: SearchSection[];
}

export interface Neighbour {
  k: string;
  name: string;
  ext: string;
  family: string;
  links: number;
  loads: number;
  embeds: number;
  container: number;
  other: number;
}

export interface NeighbourSide {
  links: number;
  others: number;
  loads: number;
  embeds: number;
  container: number;
  other: number;
  top: Neighbour[];
}

/** /api/graph/file/<key>: one file in a few words, with its references both ways. */
export interface FileAnswer {
  catalog: string;
  key: string;
  name: string;
  names: number;
  ext: string;
  family: string;
  kind: string | null;
  copies: number;
  storedBytes: number;
  classification: { review: string; kind: string | null; dataType: string | null; explanation: string | null; closed: boolean } | null;
  out: NeighbourSide;
  in: NeighbourSide;
}

/** /api/key/<key>: every block the database has about one key, as rows (the raw values). */
export interface KeyAnswer {
  key: string;
  catalog: string;
  sections: SearchSection[];
}

/** Words for an address that has no EDGEdb: where it looked, and the two settings that choose it. */
export function notHere(base: string): string {
  return `There is no EDGEdb at ${base}. It comes from the setting edgedb.url, or when that is empty, from edgemods.site plus /edgedb: for edgemods.ai, leave edgemods.site at https://edgemods.ai and edgedb.url empty (or set it to https://edgemods.ai/edgedb, with /edgedb). A PC's own EDGEmods site has no EDGEdb behind it; set edgedb.url to a PC's EDGEdb API instead.`;
}

/** The address of EDGEdb under an EDGEmods site: https://edgemods.ai -> https://edgemods.ai/edgedb. */
export function edgedbBase(site: string): string {
  const u = new URL(site);
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}/edgedb`;
}

export class EdgedbClient {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly o: ClientOptions) {
    this.fetchFn = o.fetch ?? globalThis.fetch;
  }

  get base(): string {
    return this.o.base.replace(/\/+$/, '');
  }

  /** A GET on the API; `path` starts with /api/. */
  async get<T>(path: string): Promise<T> {
    const go = async (pass: string | undefined) => {
      try {
        return await this.fetchFn(`${this.base}${path}`, {
          headers: { accept: 'application/json', ...(pass ? { authorization: `Bearer ${pass}` } : {}) },
        });
      } catch {
        throw new EdgedbError(0, `${new URL(this.base).host} did not answer. Check your connection.`);
      }
    };
    let pass = await this.o.pass?.().catch(() => undefined);
    let res = await go(pass);
    if (res.status === 401) {
      pass = await this.o.signIn?.();
      if (!pass) throw new EdgedbError(401, 'Sign in to EDGEmods to use EDGEdb.', true);
      res = await go(pass);
    }
    const data = (await res.json().catch(() => undefined)) as { error?: string } | undefined;
    if (res.status === 401) throw new EdgedbError(401, 'Sign in to EDGEmods to use EDGEdb.', true);
    if (res.status === 403) throw new EdgedbError(403, data?.error ?? 'EDGEdb is not open to this account yet.');
    // A 404 without EDGEdb's own words is an address with no EDGEdb behind it, such as a PC's EDGEmods site (the
    // owner, 2027-01-01: edgemods.site left at http://localhost:8800 gave only "EDGEdb answered HTTP 404").
    // EDGEmods' own server says "not-found" for an address it does not know: edgedb.url set to the site itself
    // (https://edgemods.ai, not https://edgemods.ai/edgedb), as the owner had it the same day.
    if (res.status === 404 && (!data?.error || data.error === 'not-found')) throw new EdgedbError(404, notHere(this.base));
    if (!res.ok) throw new EdgedbError(res.status, data?.error ?? `EDGEdb answered HTTP ${res.status}.`);
    return data as T;
  }

  /**
   * A call passed on as it is, for the web pages in VS Code tabs (DB5): their `api/...` calls come through the bridge,
   * and go out with the pass, which never enters the page. The answer as status, type and text. `path` starts with /api/.
   */
  async raw(path: string, init: { method?: 'GET' | 'POST'; body?: string; contentType?: string } = {}): Promise<{ status: number; contentType: string; body: string }> {
    if (!/^\/api\/[^\s]*$/.test(path) && path !== '/health') return { status: 404, contentType: 'application/json', body: '{"error":"Not found."}' };
    const method = init.method === 'POST' ? 'POST' : 'GET';
    const go = (pass: string | undefined) => this.fetchFn(`${this.base}${path}`, {
      method,
      headers: { accept: 'application/json, text/plain, */*', ...(pass ? { authorization: `Bearer ${pass}` } : {}), ...(method === 'POST' ? { 'content-type': init.contentType || 'application/json' } : {}) },
      ...(method === 'POST' ? { body: init.body ?? '' } : {}),
    });
    try {
      let pass = await this.o.pass?.().catch(() => undefined);
      let res = await go(pass);
      if (res.status === 401) {
        pass = await this.o.signIn?.();
        if (pass) res = await go(pass);
      }
      return { status: res.status, contentType: res.headers.get('content-type') ?? 'application/json', body: await res.text() };
    } catch {
      return { status: 502, contentType: 'application/json', body: JSON.stringify({ error: `${new URL(this.base).host} did not answer. Check your connection.` }) };
    }
  }

  search(q: string, per = 15): Promise<SearchAnswer> {
    return this.get(`/api/search?q=${encodeURIComponent(q)}&per=${per}`);
  }

  file(key: string): Promise<FileAnswer> {
    return this.get(`/api/graph/file/${encodeURIComponent(key)}`);
  }

  key(key: string): Promise<KeyAnswer> {
    return this.get(`/api/key/${encodeURIComponent(key)}`);
  }
}
