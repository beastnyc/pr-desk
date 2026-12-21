import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBluesky, postUrl, routesIn } from '../scout/requests.mjs';

const post = (n, text, extra = {}) => ({
  uri: `at://did:plc:abc${n}/app.bsky.feed.post/3kpost${n}`,
  author: { did: `did:plc:abc${n}`, handle: `reporter${n}.bsky.social`, displayName: `Reporter ${n}` },
  record: { text, createdAt: '2026-12-21T09:00:00Z', ...extra.record },
  indexedAt: '2026-12-21T09:00:05Z',
});

function fakeFetch(pages, { status = 200, auth } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('createSession')) return new Response(JSON.stringify({ accessJwt: 'jwt-1' }), { status: 200 });
    const q = new URL(url).searchParams.get('q');
    const s = auth && init.headers?.authorization === 'Bearer jwt-1' ? 200 : status;
    return new Response(JSON.stringify(s === 200 ? { posts: pages[q] ?? [] } : { error: 'Forbidden' }), { status: s });
  };
  fn.calls = calls;
  return fn;
}

test('a Bluesky post link is built from its handle and record key', () => {
  assert.equal(postUrl(post(1, 'x')), 'https://bsky.app/profile/reporter1.bsky.social/post/3kpost1');
});

test('routes found in a request: emails in the text, links in facets, and the author to DM', () => {
  const p = post(1, 'Looking for crafters. Email sam@example.com or fill https://forms.example/x', {
    record: { facets: [{ features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://forms.example/x' }, { $type: 'app.bsky.richtext.facet#link', uri: 'http://insecure.example' }] }] },
  });
  assert.deepEqual(routesIn(p), [
    { kind: 'email', value: 'sam@example.com' },
    { kind: 'link', value: 'https://forms.example/x' },
    { kind: 'dm', value: 'https://bsky.app/profile/reporter1.bsky.social' },
  ]);
});

test('gathers request posts across tags, once each, newest first, from the public search', async () => {
  const shared = post(1, '#journorequest #prrequest Need ADHD founders', {});
  const fetch = fakeFetch({ '#journorequest': [shared, post(2, '#journorequest Gift guide ideas')], '#prrequest': [shared] });
  const out = await fromBluesky({ base: 'https://public.api.example', since: new Date('2026-12-20T12:00:00Z'), tags: ['journorequest', 'prrequest'], fetch });
  assert.equal(out.length, 2);
  assert.equal(out[0].source, 'bluesky');
  assert.equal(out[0].sourceUrl, 'https://bsky.app/profile/reporter1.bsky.social/post/3kpost1');
  assert.equal(out[0].requester, 'Reporter 1');
  assert.match(fetch.calls[0].url, /app\.bsky\.feed\.searchPosts\?q=%23journorequest&sort=latest&since=2026-12-20T12%3A00%3A00\.000Z&limit=50/);
});

test('posts older than the last run are skipped', async () => {
  const old = post(3, '#journorequest old', { record: { createdAt: '2026-12-19T09:00:00Z' } });
  const out = await fromBluesky({ base: 'https://x.example', since: new Date('2026-12-20T00:00:00Z'), tags: ['journorequest'], fetch: fakeFetch({ '#journorequest': [old] }) });
  assert.equal(out.length, 0);
});

test('when public search is refused, it says so plainly, or signs in if an app password is set', async () => {
  const refused = fakeFetch({ '#journorequest': [post(1, 'x')] }, { status: 403 });
  await assert.rejects(fromBluesky({ base: 'https://x.example', since: new Date(0), tags: ['journorequest'], fetch: refused }), /refused the public search \(403\).*BLUESKY_HANDLE/s);
  const withLogin = fakeFetch({ '#journorequest': [post(1, '#journorequest x')] }, { status: 403, auth: true });
  const out = await fromBluesky({ base: 'https://x.example', since: new Date(0), tags: ['journorequest'], fetch: withLogin, login: { handle: 'me.example', appPassword: 'app-pw', service: 'https://pds.example' } });
  assert.equal(out.length, 1);
  assert.ok(withLogin.calls.some((c) => c.url === 'https://pds.example/xrpc/com.atproto.server.createSession'));
});
