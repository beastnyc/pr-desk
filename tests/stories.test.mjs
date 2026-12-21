import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addStory, editStory, listStories } from '../stories.js';
import { InputError } from '../errors.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `s${++n}` };
const fresh = () => ({
  brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }, { id: 'b2', name: 'My Hyperfix', status: 'in progress' }],
  angles: [{ id: 'a1', brandId: 'b1', title: 'Learning in public' }, { id: 'a9', brandId: 'b2', title: 'Other' }],
});

test('a story keeps your words, its brand, angle and terms, and stays out of the deck until picked', () => {
  const data = fresh();
  const s = addStory(data, { title: ' The tea company ', story: 'We made tea cookies.\nThen I burned out.', brandId: 'b1', angleId: 'a1', terms: [' multipotentiality ', ''] }, opts);
  assert.equal(s.title, 'The tea company');
  assert.equal(s.story, 'We made tea cookies.\nThen I burned out.');
  assert.equal(s.brandId, 'b1');
  assert.equal(s.angleId, 'a1');
  assert.deepEqual(s.terms, ['multipotentiality']);
  assert.equal(s.inDeck, false);
  assert.deepEqual(data.stories, [s]);
});

test('a story needs a title and its words; the angle must belong to its brand', () => {
  assert.throws(() => addStory(fresh(), { title: ' ', story: 'x' }, opts), (e) => e instanceof InputError && e.status === 400 && /title/i.test(e.message));
  assert.throws(() => addStory(fresh(), { title: 'x', story: ' ' }, opts), /story/i);
  assert.throws(() => addStory(fresh(), { title: 'x', story: 'y', brandId: 'b1', angleId: 'a9' }, opts), /angle/i);
  assert.throws(() => addStory(fresh(), { title: 'x', story: 'y', angleId: 'a1' }, opts), /angle/i);
  assert.equal(addStory(fresh(), { title: 'x', story: 'y' }, opts).brandId, null);
});

test('edit changes only what is given; picking it for the deck is a yes/no', () => {
  const data = fresh();
  const s = addStory(data, { title: 'x', story: 'y', brandId: 'b1' }, opts);
  const e = editStory(data, s.id, { inDeck: true }, opts);
  assert.equal(e.inDeck, true);
  assert.equal(e.story, 'y');
  assert.throws(() => editStory(data, 'missing', {}, opts), (x) => x.status === 404);
});

test('stories list newest first and narrow to a brand', () => {
  const data = fresh();
  addStory(data, { title: 'one', story: 'y', brandId: 'b1' }, { now: () => new Date('2026-12-01T00:00:00Z'), newId: () => 'x1' });
  addStory(data, { title: 'two', story: 'y', brandId: 'b2' }, { now: () => new Date('2026-12-02T00:00:00Z'), newId: () => 'x2' });
  addStory(data, { title: 'three', story: 'y' }, { now: () => new Date('2026-12-03T00:00:00Z'), newId: () => 'x3' });
  assert.deepEqual(listStories(data).map((s) => s.title), ['three', 'two', 'one']);
  assert.deepEqual(listStories(data, { brandId: 'b1' }).map((s) => s.title), ['one']);
});
