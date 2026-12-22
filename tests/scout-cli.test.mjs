import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../server.js';
import { createStore } from '../store.js';
import { webQueries } from '../scout/web.mjs';
import { context, lookAhead, lookedAhead, mentionSearches, noteFinds, openFinds, postFinds, postMentions, postSeasonIdeas, postSeasons, readState, writeState } from '../scout/scout.mjs';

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

test('finds lists the open finds still missing requirements or ideas, and note fills them in', async () => {
  await withDesk(async (base) => {
    const me = await json(base, '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' });
    const find = (n, extra = {}) => ({ source: 'web', sourceUrl: `https://example.com/cfp-${n}`, title: `Call ${n}`, brandId: me.id, contact: { kind: 'form', value: 'https://example.com/apply' }, ...extra });
    await postFinds({ deskUrl: base, key: 'k', finds: [find(1), find(2, { requirements: ['Online'], ideas: [{ format: 'talk', title: 'T' }] })] });
    const open = await openFinds({ deskUrl: base });
    assert.deepEqual(open.map((o) => [o.title, o.needsNotes]), [['Call 1', true], ['Call 2', false]]);
    assert.equal(open[0].sourceUrl, 'https://example.com/cfp-1');
    const report = await noteFinds({ deskUrl: base, key: 'k', notes: [
      { id: open[0].id, requirements: ['Abstract 300 words'], ideas: [{ format: 'workshop', title: 'Hand-written HTML' }] },
      { id: 'nope', requirements: [] },
    ] });
    assert.deepEqual(report.map((r) => r.result), ['noted', 'refused: No opportunity with that id']);
    const after = await openFinds({ deskUrl: base });
    assert.equal(after[0].needsNotes, false);
  });
});

test('context carries your research terms for ideas, and web searches never include them', async () => {
  const terms = { list: async () => ({ available: true, terms: [{ id: 'term:Cascade Synthesis', name: 'Cascade Synthesis', kind: 'concept', about: 'Insights chain. More text.', drafted: ['about'] }] }) };
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-scout-')) });
  const server = createServer({ store, margotKey: 'k', terms });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const me = await json(base, '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' });
    await json(base, '/api/angles', { brandId: me.id, title: 'Learning in public' });
    const ctx = await context({ deskUrl: base });
    assert.deepEqual(ctx.terms, [{ name: 'Cascade Synthesis', kind: 'concept', about: 'Insights chain. More text.', aiDrafted: true }]);
    assert.ok(!JSON.stringify(webQueries(ctx)).includes('Cascade'), 'research terms stay out of web searches');
  } finally { await new Promise((r) => server.close(r)); }
});

test('mention searches come only from the names Bianca approved, and posted mentions report each result', async () => {
  await withDesk(async (base) => {
    assert.deepEqual(await mentionSearches({ deskUrl: base }), []);
    await fetch(base + '/api/mentions/watch', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ names: ['Bianca East'] }) });
    const q = await mentionSearches({ deskUrl: base });
    assert.deepEqual(q.map((x) => x.name), ['Bianca East']);
    const m = (n, extra = {}) => ({ url: `https://example.com/${n}`, title: `Mention ${n}`, sentiment: 'neutral', ...extra });
    const report = await postMentions({ deskUrl: base, key: 'k', mentions: [m(1), m(1), m(2, { url: 'http://x.com' })] });
    assert.deepEqual(report.map((r) => r.result), ['added', 'duplicate', 'refused: A mention needs its https link']);
  });
});

test('look-ahead: Margot files windows with sources, adds ideas to accepted ones, and records the month', async () => {
  await withDesk(async (base) => {
    const me = await json(base, '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' });
    const look = await lookAhead({ deskUrl: base });
    assert.equal(look.due, true);
    const w = (name, extra = {}) => ({ name, start: '2027-04-01', end: '2027-04-30', kind: 'awareness', brandIds: [me.id], sourceUrl: 'https://example.org/aam', ...extra });
    const report = await postSeasons({ deskUrl: base, key: 'k', windows: [w('Autism Acceptance Month'), w('Autism Acceptance Month'), w('No source', { sourceUrl: '' })] });
    assert.deepEqual(report.map((r) => r.result), ['suggested', 'duplicate', 'refused: Margot needs a source link for every date she suggests']);
    const [s] = await fetch(base + '/api/seasons?status=suggested').then((r) => r.json());
    const early = await postSeasonIdeas({ deskUrl: base, key: 'k', ideas: [{ id: s.id, ideas: ['A talk'] }] });
    assert.equal(early[0].result, 'not accepted yet');
    await json(base, `/api/seasons/${s.id}/accept`, {});
    assert.deepEqual((await lookAhead({ deskUrl: base })).needIdeas.map((x) => x.id), [s.id]);
    const ok = await postSeasonIdeas({ deskUrl: base, key: 'k', ideas: [{ id: s.id, ideas: ['A talk', 'A post series'] }] });
    assert.equal(ok[0].result, 'added');
    await lookedAhead({ deskUrl: base, key: 'k' });
    assert.equal((await lookAhead({ deskUrl: base })).due, false);
  });
});

test('the pitch-scout skill has the monthly look-ahead step and its rules', async () => {
  const skill = await readFile(new URL('../margot/pitch-scout/SKILL.md', import.meta.url), 'utf8');
  for (const cmd of ['look-ahead', 'post-seasons', 'season-ideas', 'looked-ahead']) assert.match(skill, new RegExp(`scout\\.mjs ${cmd}`));
  assert.match(skill, /never (guess|invent|make up) a date/i);
});
