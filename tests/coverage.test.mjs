import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCoverage, editCoverage, listCoverage, COVERAGE_TYPES } from '../coverage.js';

const now = () => new Date('2026-12-21T14:00:00Z');
function world() {
  return {
    brands: [{ id: 'b1', name: 'Bianca East' }, { id: 'b2', name: 'My Hyperfix' }],
    contacts: [{ id: 'c1', name: 'Sam', outlet: 'The Daily Edit' }],
    angles: [],
    pitches: [{ id: 'p1', contactId: 'c1', brandId: 'b2', status: 'booked', subject: 'Hyperfixations', history: [] }],
    coverage: [], opportunities: [],
  };
}
const win = (extra = {}) => ({ brandId: 'b1', outlet: 'The Daily Edit', title: 'Learning in public at 40', url: 'https://dailyedit.example/story', date: '2026-12-18', type: 'article', ...extra });

test('a win saves with its outlet, link, date and type', () => {
  const data = world();
  const c = addCoverage(data, win(), { now });
  assert.equal(c.outlet, 'The Daily Edit');
  assert.equal(c.type, 'article');
  assert.equal(data.coverage.length, 1);
  assert.deepEqual(COVERAGE_TYPES, ['article', 'podcast', 'quote', 'mention', 'video', 'talk']);
});

test('a win linked to a pitch takes that pitch\'s brand, and the pitch must exist', () => {
  const data = world();
  const c = addCoverage(data, win({ pitchId: 'p1', brandId: '' }), { now });
  assert.equal(c.brandId, 'b2');
  assert.equal(c.pitchId, 'p1');
  assert.throws(() => addCoverage(data, win({ pitchId: 'nope' }), { now }), { status: 400 });
});

test('bad input is refused', () => {
  const data = world();
  assert.throws(() => addCoverage(data, win({ outlet: '' }), { now }), { status: 400 });
  assert.throws(() => addCoverage(data, win({ url: 'http://insecure.example' }), { now }), { status: 400 });
  assert.throws(() => addCoverage(data, win({ date: 'yesterday' }), { now }), { status: 400 });
  assert.throws(() => addCoverage(data, win({ type: 'billboard' }), { now }), { status: 400 });
  assert.throws(() => addCoverage(data, win({ brandId: 'nope' }), { now }), { status: 400 });
  assert.doesNotThrow(() => addCoverage(data, win({ url: '' }), { now }));
});

test('the list is newest first, filters by brand, and names the pitch', () => {
  const data = world();
  addCoverage(data, win({ date: '2026-11-02', title: 'Older' }), { now });
  addCoverage(data, win({ pitchId: 'p1', brandId: '', date: '2026-12-20', title: 'Newest' }), { now });
  addCoverage(data, win({ date: '2026-12-01', title: 'Middle' }), { now });
  assert.deepEqual(listCoverage(data).map((c) => c.title), ['Newest', 'Middle', 'Older']);
  assert.deepEqual(listCoverage(data, { brandId: 'b1' }).map((c) => c.title), ['Middle', 'Older']);
  const newest = listCoverage(data)[0];
  assert.equal(newest.brand.name, 'My Hyperfix');
  assert.equal(newest.pitch.subject, 'Hyperfixations');
});

test('a win can be corrected', () => {
  const data = world();
  const c = addCoverage(data, win(), { now });
  editCoverage(data, c.id, { title: 'Fixed title', type: 'quote' }, { now });
  assert.deepEqual([c.title, c.type, c.outlet], ['Fixed title', 'quote', 'The Daily Edit']);
  assert.throws(() => editCoverage(data, 'nope', {}, { now }), { status: 404 });
});
