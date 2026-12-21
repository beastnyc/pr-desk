import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addBrand, editBrand, migrateBrands, BRAND_KINDS, BRAND_STATUSES } from '../brands.js';
import { createStore, EMPTY } from '../store.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `b${++n}` };
const fresh = () => structuredClone({ ...EMPTY });

test('the store has a brands list', () => {
  assert.deepEqual(EMPTY.brands, []);
});

test('kinds and statuses', () => {
  assert.deepEqual(BRAND_KINDS, ['personal', 'project']);
  assert.deepEqual(BRAND_STATUSES, ['in progress', 'launching soon', 'live']);
});

test('a brand needs a name and a kind; defaults to in progress', () => {
  const data = fresh();
  assert.throws(() => addBrand(data, { kind: 'project' }, opts), /name/i);
  assert.throws(() => addBrand(data, { name: 'X', kind: 'company' }, opts), /kind/i);
  const b = addBrand(data, { name: ' My Hyperfix ', kind: 'project', url: 'https://myhyperfix.org', oneLine: 'For hobby hoppers' }, opts);
  assert.equal(b.name, 'My Hyperfix');
  assert.equal(b.status, 'in progress');
  assert.equal(b.url, 'https://myhyperfix.org');
  assert.deepEqual(data.brands, [b]);
});

test('brand names are unique, ignoring case', () => {
  const data = fresh();
  addBrand(data, { name: 'Bianca East', kind: 'personal' }, opts);
  assert.throws(() => addBrand(data, { name: 'bianca east', kind: 'project' }, opts), (e) => e.status === 409);
});

test('url must be https and press email must be an address', () => {
  assert.throws(() => addBrand(fresh(), { name: 'X', kind: 'project', url: 'javascript:alert(1)' }, opts), /https/i);
  assert.throws(() => addBrand(fresh(), { name: 'X', kind: 'project', pressEmail: 'nope' }, opts), /email/i);
});

test('edit changes the given fields; status must be known', () => {
  const data = fresh();
  const b = addBrand(data, { name: 'My Hyperfix', kind: 'project' }, opts);
  assert.equal(editBrand(data, b.id, { status: 'live', bio: 'Bio' }, opts).status, 'live');
  assert.equal(b.bio, 'Bio');
  assert.throws(() => editBrand(data, b.id, { status: 'done' }, opts), /status/i);
  assert.throws(() => editBrand(data, 'nope', {}, opts), (e) => e.status === 404);
});

test('old project names become brands, matched by name, and the move runs once', () => {
  const data = fresh();
  addBrand(data, { name: 'My Hyperfix', kind: 'project' }, opts);
  data.angles.push({ id: 'a1', project: 'my hyperfix', title: 'T' }, { id: 'a2', project: 'Bianca East', title: 'U' });
  data.pitches.push({ id: 'p1', project: 'Cherry Sauce', contactId: 'c', status: 'idea', history: [] });
  assert.equal(migrateBrands(data, opts), true);
  const byName = Object.fromEntries(data.brands.map((b) => [b.name, b]));
  assert.deepEqual(Object.keys(byName).sort(), ['Bianca East', 'Cherry Sauce', 'My Hyperfix']);
  assert.equal(byName['Bianca East'].kind, 'personal');
  assert.equal(byName['Cherry Sauce'].kind, 'project');
  assert.equal(data.angles[0].brandId, byName['My Hyperfix'].id);
  assert.equal(data.angles[1].brandId, byName['Bianca East'].id);
  assert.equal(data.pitches[0].brandId, byName['Cherry Sauce'].id);
  assert.ok(!('project' in data.angles[0]) && !('project' in data.pitches[0]));
  assert.equal(migrateBrands(data, opts), false);
  assert.equal(data.brands.length, 3);
});

test('loading an old data file moves it to brands and keeps everything', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'prd-brand-'));
  await mkdir(dir, { recursive: true });
  const old = { contacts: [{ id: 'c1', name: 'Ana' }], angles: [{ id: 'a1', project: 'My Hyperfix', title: 'T' }], pitches: [{ id: 'p1', project: 'My Hyperfix', contactId: 'c1', status: 'idea', history: [] }], coverage: [] };
  await writeFile(path.join(dir, 'pr.json'), JSON.stringify(old));
  const data = await createStore({ dir }).load();
  assert.equal(data.brands.length, 1);
  assert.equal(data.brands[0].name, 'My Hyperfix');
  assert.equal(data.angles[0].brandId, data.brands[0].id);
  assert.equal(data.pitches[0].brandId, data.brands[0].id);
  assert.deepEqual(data.contacts, old.contacts);
});

test('the move to brands is saved, so brand ids stay the same across loads', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'prd-brand-'));
  await writeFile(path.join(dir, 'pr.json'), JSON.stringify({ angles: [{ id: 'a1', project: 'My Hyperfix', title: 'T' }], pitches: [] }));
  const store = createStore({ dir });
  const first = await store.load();
  const second = await store.load();
  assert.equal(second.brands.length, 1);
  assert.equal(second.brands[0].id, first.brands[0].id);
  assert.equal(second.angles[0].brandId, first.brands[0].id);
});
