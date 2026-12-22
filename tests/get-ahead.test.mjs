import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSeason, removeSeason, getAheadOf } from '../seasons.js';
import { todayOf } from '../today.js';
import { addPitch, editPitch } from '../pitches.js';
import { addWork } from '../work.js';
import { addEvent } from '../events.js';
import { addStory } from '../stories.js';
import { InputError } from '../errors.js';

const NOW = new Date('2027-01-10T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `id${++n}` };
const world = () => ({
  brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }, { id: 'b2', name: 'My Hyperfix', status: 'live' }],
  contacts: [{ id: 'c1', name: 'Ana', role: 'journalist', email: 'ana@example.org' }],
  angles: [], pitches: [], crises: [],
});
// NCW 2027: Mar 15 to 21. Podcasts by Jan 18, online by Feb 22, posts by Mar 1, print by Oct 15 (passed).
const ncw = (data, extra = {}) => addSeason(data, { name: 'Neurodiversity Celebration Week', start: '2027-03-15', end: '2027-03-21', kind: 'awareness', brandIds: ['b1'], ...extra }, opts);

test('Get ahead lists every pitch-by, posts-by and deadline in the next 14 days, soonest first', () => {
  const data = world();
  const w = ncw(data, { deadline: '2027-01-12' });
  const items = getAheadOf(data, { today: '2027-01-10' });
  assert.deepEqual(items.map((i) => [i.what, i.by]), [['deadline', '2027-01-12'], ['podcast', '2027-01-18']]);
  assert.equal(items[1].seasonId, w.id);
  assert.equal(items[1].name, 'Neurodiversity Celebration Week');
  assert.equal(items[1].start, '2027-03-15');
  // Today counts, and so does day 14; day 15 doesn't.
  assert.deepEqual(getAheadOf(data, { today: '2027-01-18' }).map((i) => i.what), ['podcast']);
  assert.deepEqual(getAheadOf(data, { today: '2027-02-08' }).map((i) => i.what), ['online']);
  assert.deepEqual(getAheadOf(data, { today: '2027-02-07' }), []);
});

test('Get ahead follows the brand switch; a window with no brands shows for every brand', () => {
  const data = world();
  ncw(data);
  addSeason(data, { name: 'Your launch', start: '2027-03-08', kind: 'launch', brandIds: [] }, opts);
  assert.equal(getAheadOf(data, { today: '2027-01-10', brandId: 'b2' }).length, 1);
  assert.equal(getAheadOf(data, { today: '2027-01-10', brandId: 'b1' }).length, 2);
});

test('Today carries Get ahead, and keeps it during a crisis (planning is not a nudge to a journalist)', () => {
  const data = world();
  ncw(data);
  assert.equal(todayOf(data, { today: '2027-01-10' }).getAhead.length, 1);
  data.crises.push({ id: 'x', title: 'x', status: 'open' });
  assert.equal(todayOf(data, { today: '2027-01-10' }).getAhead.length, 1);
});

test('a pitch, work item, event or story can be tagged to a window, and only to one that exists', () => {
  const data = world();
  const w = ncw(data);
  const { pitch } = addPitch(data, { contactId: 'c1', brandId: 'b1', seasonId: w.id }, opts);
  assert.equal(pitch.seasonId, w.id);
  assert.equal(addPitch(data, { contactId: 'c1', brandId: 'b1' }, opts).pitch.seasonId, null);
  editPitch(data, pitch.id, { seasonId: '' }, opts);
  assert.equal(pitch.seasonId, null);
  assert.equal(addWork(data, { type: 'press release', title: 'NCW release', seasonId: w.id }, opts).seasonId, w.id);
  assert.equal(addEvent(data, { title: 'NCW panel', date: '2027-03-16', role: 'speaker', seasonId: w.id }, opts).seasonId, w.id);
  assert.equal(addStory(data, { title: 'Why', story: 'Because.', seasonId: w.id }, opts).seasonId, w.id);
  assert.throws(() => addWork(data, { type: 'press release', title: 'x', seasonId: 'nope' }, opts), (e) => e instanceof InputError && /window/.test(e.message));
  assert.throws(() => addPitch(data, { contactId: 'c1', brandId: 'b1', seasonId: 'nope' }, opts), /window/);
});

test('removing a window untags what was tagged to it, and keeps the things themselves', () => {
  const data = world();
  const w = ncw(data);
  const item = addWork(data, { type: 'press release', title: 'NCW release', seasonId: w.id }, opts);
  removeSeason(data, w.id);
  assert.equal(item.seasonId, null);
  assert.equal(data.work.length, 1);
});
