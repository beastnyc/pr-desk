import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../server.js';
import { createStore } from '../store.js';
import { context, postFinds, readState, writeState } from '../scout/scout.mjs';

async function withDesk(fn) {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-scout-')) });
  const server = createServer({ store, margotKey: 'k' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { await new Promise((r) => server.close(r)); }
}
const json = (base, url, body) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

test('context lists each brand with its angles, live brands marked, for Margot to match against', async () => {
  await withDesk(async (base) => {
    const me = await json(base, '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' });
    await json(base, '/api/brands', { name: 'My Hyperfix', kind: 'project', status: 'in progress' });
    await json(base, '/api/angles', { brandId: me.id, title: 'Lifelong amateur', hook: 'Learning in public' });
    const ctx = await context({ deskUrl: base });
    assert.deepEqual(ctx.brands.map((b) => [b.name, b.live, b.angles.length]), [['Bianca East', true, 1], ['My Hyperfix', false, 0]]);
    assert.equal(ctx.brands[0].angles[0].hook, 'Learning in public');
  });
});

test('post reports added, duplicate, over limit and refused finds', async () => {
  await withDesk(async (base) => {
    const me = await json(base, '/api/brands', { name: 'Bianca East', kind: 'personal' });
    const find = (n, extra = {}) => ({ source: 'bluesky', sourceUrl: `https://bsky.app/profile/r/post/${n}`, title: `Find ${n}`, brandId: me.id, contact: { kind: 'dm', value: 'https://bsky.app/profile/r' }, ...extra });
    const finds = [find(1), find(1), find(2, { contact: null }), ...[3, 4, 5, 6, 7].map((n) => find(n))];
    const report = await postFinds({ deskUrl: base, key: 'k', finds });
    assert.deepEqual(report.map((r) => r.result), ['added', 'duplicate', 'refused: A find needs a way to reach them (email, form, link, dm)', 'added', 'added', 'added', 'added', 'over limit']);
  });
});

test('the run state starts a day back and moves forward when recorded', async () => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'prd-state-')), 'scout-state.json');
  const now = new Date('2026-12-21T12:00:00Z');
  assert.equal((await readState(file, now)).toISOString(), '2026-12-20T12:00:00.000Z');
  await writeState(file, now);
  assert.equal((await readState(file)).toISOString(), now.toISOString());
  assert.match(await readFile(file, 'utf8'), /lastRun/);
});
