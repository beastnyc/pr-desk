// Journalist and podcast requests posted publicly on Bluesky (#journorequest and friends).
// This only gathers raw posts; Margot decides which fit Bianca's brands.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

export function postUrl(p) {
  const rkey = p.uri.split('/').at(-1);
  return `https://bsky.app/profile/${p.author.handle}/post/${rkey}`;
}

// Ways to reach the poster, best first: an email in the text, a link they shared, a DM.
export function routesIn(p) {
  const routes = [];
  const seen = new Set();
  const add = (kind, value) => { if (!seen.has(value)) { seen.add(value); routes.push({ kind, value }); } };
  for (const email of p.record.text.match(EMAIL) ?? []) add('email', email.replace(/\.$/, ''));
  for (const facet of p.record.facets ?? []) {
    for (const f of facet.features ?? []) if (f.$type === 'app.bsky.richtext.facet#link' && isHttps(f.uri)) add('link', f.uri);
  }
  add('dm', `https://bsky.app/profile/${p.author.handle}`);
  return routes;
}

async function signIn({ handle, appPassword, service = 'https://bsky.social' }, fetch) {
  const res = await fetch(`${service}/xrpc/com.atproto.server.createSession`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: handle, password: appPassword }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Bluesky sign-in answered ${res.status}`);
  return { service, jwt: (await res.json()).accessJwt };
}

export async function fromBluesky({ base, since, tags, fetch = globalThis.fetch, login }) {
  let session = null;
  async function search(q) {
    const params = new URLSearchParams({ q, sort: 'latest', since: since.toISOString(), limit: '50' });
    const host = session ? session.service : base;
    const headers = session ? { authorization: `Bearer ${session.jwt}` } : {};
    const res = await fetch(`${host}/xrpc/app.bsky.feed.searchPosts?${params}`, { headers, signal: AbortSignal.timeout(10_000) });
    if (res.status === 403 && !session) {
      if (!login?.handle || !login?.appPassword) {
        throw new Error('Bluesky refused the public search (403). It does this at busy times; try again later, or set BLUESKY_HANDLE and BLUESKY_APP_PASSWORD so the scout can sign in.');
      }
      session = await signIn(login, fetch);
      return search(q);
    }
    if (!res.ok) throw new Error(`Bluesky search answered ${res.status}`);
    return (await res.json()).posts ?? [];
  }

  const byUri = new Map();
  for (const tag of tags) {
    for (const p of await search(`#${tag}`)) {
      if (new Date(p.record.createdAt) <= since || byUri.has(p.uri)) continue;
      byUri.set(p.uri, p);
    }
  }
  return [...byUri.values()]
    .sort((a, b) => b.record.createdAt.localeCompare(a.record.createdAt))
    .map((p) => ({
      source: 'bluesky',
      sourceUrl: postUrl(p),
      requester: p.author.displayName || p.author.handle,
      text: p.record.text,
      postedAt: p.record.createdAt,
      routes: routesIn(p),
    }));
}
