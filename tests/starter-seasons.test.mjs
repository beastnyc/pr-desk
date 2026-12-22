import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../server.js';
import { createStore } from '../store.js';
import { loadSeasons } from '../starter/load-seasons.mjs';

const starter = JSON.parse(await readFile(new URL('../starter/seasons-2027.json', import.meta.url), 'utf8'));

test('every starter window has a confirmed https source, and only the four confirmed dates are in it', () => {
  assert.deepEqual(starter.map((w) => [w.name, w.start, w.end]), [
    ['Neurodiversity Celebration Week', '2027-03-15', '2027-03-21'],
    ['Autism Acceptance Month', '2027-04-01', '2027-04-30'],
    ['Disability Pride Month', '2027-07-01', '2027-07-31'],
    ['ADHD Awareness Month', '2027-10-01', '2027-10-31'],
  ]);
  for (const w of starter) assert.match(w.sourceUrl, /^https:\/\//);
});

async function withDesk(fn) {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-starter-')) });
  const server = createServer({ store });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { await fn(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((r) => server.close(r)); }
}

test('the loader matches brands by name, skips brands that are not live, and never loads a window twice', async () => {
  await withDesk(async (base) => {
    const post = (u, b) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
    const me = await post('/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' });
    const windows = [...starter, { name: 'Gift guides', start: '2027-11-01', end: '2027-12-31', kind: 'gift-guides', brands: ['Black Ramen Studio'], sourceUrl: 'https://example.org/g' }];
    const first = await loadSeasons({ deskUrl: base, windows });
    assert.deepEqual(first.map((r) => r.result), ['added', 'added', 'added', 'added', 'skipped: no live brand (Black Ramen Studio)']);
    const listed = await fetch(`${base}/api/seasons`).then((r) => r.json());
    assert.equal(listed.length, 4);
    assert.deepEqual(listed[0].brandIds, [me.id]);
    const again = await loadSeasons({ deskUrl: base, windows: starter });
    assert.deepEqual(again.map((r) => r.result), ['already there', 'already there', 'already there', 'already there']);
  });
});
