import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore, EMPTY } from '../store.js';

const tmp = () => mkdtemp(path.join(tmpdir(), 'prd-store-'));

test('load on a fresh folder returns the six empty lists', async () => {
  const store = createStore({ dir: await tmp() });
  assert.deepEqual(await store.load(), { brands: [], contacts: [], angles: [], pitches: [], coverage: [], opportunities: [] });
  assert.deepEqual(EMPTY, { brands: [], contacts: [], angles: [], pitches: [], coverage: [], opportunities: [] });
});

test('save then load round-trips the data', async () => {
  const store = createStore({ dir: await tmp() });
  const data = { ...EMPTY, contacts: [{ id: 'c1', name: 'A. Editor', outlet: 'Some Mag' }] };
  await store.save(data);
  assert.deepEqual(await store.load(), data);
});

test('a crash mid-save leaves the previous file whole', async () => {
  const dir = await tmp();
  await createStore({ dir }).save({ ...EMPTY, contacts: [{ id: 'c1' }] });
  const crashing = createStore({ dir, fs: { rename: async () => { throw new Error('power cut'); } } });
  await assert.rejects(crashing.save({ ...EMPTY }), /power cut/);
  const onDisk = JSON.parse(await readFile(path.join(dir, 'pr.json'), 'utf8'));
  assert.deepEqual(onDisk.contacts, [{ id: 'c1' }]);
});

test('keeps only the 10 newest backups', async () => {
  const dir = await tmp();
  let t = Date.parse('2026-12-21T00:00:00Z');
  const store = createStore({ dir, now: () => new Date((t += 1000)) });
  for (let i = 0; i < 13; i++) await store.save({ ...EMPTY, contacts: [{ id: `c${i}` }] });
  const files = (await readdir(path.join(dir, 'backups'))).sort();
  assert.equal(files.length, 10);
  const newest = JSON.parse(await readFile(path.join(dir, 'backups', files.at(-1)), 'utf8'));
  assert.deepEqual(newest.contacts, [{ id: 'c12' }]);
  const oldest = JSON.parse(await readFile(path.join(dir, 'backups', files[0]), 'utf8'));
  assert.deepEqual(oldest.contacts, [{ id: 'c3' }]);
});
