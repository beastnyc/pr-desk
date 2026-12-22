import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEASON_KINDS, LEAD_DEFAULTS, addSeason, editSeason, removeSeason, listSeasons, leadTimesOf, saveLeadTimes } from '../seasons.js';
import { addMonths } from '../dates.js';
import { InputError } from '../errors.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `w${++n}` };
const fresh = () => ({ brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }, { id: 'b2', name: 'My Hyperfix', status: 'in progress' }] });
const adhd = (extra = {}) => ({ name: 'ADHD Awareness Month', start: '2027-10-01', end: '2027-10-31', kind: 'awareness', brandIds: ['b1'], sourceUrl: 'https://example.org/adhd-month', ...extra });

test('months step back to the same day, or the last day of a shorter month', () => {
  assert.equal(addMonths('2027-10-01', -5), '2027-05-01');
  assert.equal(addMonths('2027-07-31', -5), '2027-02-28');
  assert.equal(addMonths('2027-01-15', -2), '2026-11-15');
});

test('a window has a name, dates, a kind, brands and the link its date came from', () => {
  assert.deepEqual(SEASON_KINDS, ['awareness', 'holiday', 'conference', 'awards', 'gift-guides', 'launch']);
  const data = fresh();
  const w = addSeason(data, adhd({ deadline: '2027-06-01', notes: ' x ' }), opts);
  assert.equal(w.name, 'ADHD Awareness Month');
  assert.deepEqual(w.brandIds, ['b1']);
  assert.equal(w.deadline, '2027-06-01');
  assert.equal(w.notes, 'x');
  assert.equal(w.status, 'accepted');
  assert.deepEqual(data.seasons, [w]);
});

test('bad input is refused: dates, order, kind, brands, http links', () => {
  assert.throws(() => addSeason(fresh(), adhd({ name: ' ' }), opts), (e) => e instanceof InputError && /name/i.test(e.message));
  assert.throws(() => addSeason(fresh(), adhd({ start: 'Oct 1' }), opts), /YYYY-MM-DD/);
  assert.throws(() => addSeason(fresh(), adhd({ end: '2027-09-30' }), opts), /end/i);
  assert.throws(() => addSeason(fresh(), adhd({ kind: 'party' }), opts), /Kind/);
  assert.throws(() => addSeason(fresh(), adhd({ brandIds: ['nope'] }), opts), (e) => e.status === 400 || e.status === 404);
  assert.throws(() => addSeason(fresh(), adhd({ sourceUrl: 'http://x.org' }), opts), /https/);
  assert.equal(addSeason(fresh(), adhd({ end: '' }), opts).end, '2027-10-01');
});

test('pitch-by dates come from the lead times: print 5 months, podcasts 8 weeks, online 3 weeks, posts 2 weeks', () => {
  assert.deepEqual(LEAD_DEFAULTS, { printMonths: 5, podcastWeeks: 8, onlineWeeks: 3, postsWeeks: 2 });
  const data = fresh();
  addSeason(data, adhd(), opts);
  const [w] = listSeasons(data, { from: '2027-01-01', to: '2027-12-31' });
  assert.deepEqual(w.pitchBy, { print: '2027-05-01', podcast: '2027-08-06', online: '2027-09-10' });
  assert.equal(w.prepBy, '2027-09-17');
});

test('you can change the lead times; they must be whole numbers in range', () => {
  const data = fresh();
  assert.deepEqual(leadTimesOf(data), LEAD_DEFAULTS);
  saveLeadTimes(data, { printMonths: 4, podcastWeeks: 6, onlineWeeks: 2, postsWeeks: 1 });
  addSeason(data, adhd(), opts);
  const [w] = listSeasons(data, { from: '2027-10-01', to: '2027-10-01' });
  assert.deepEqual(w.pitchBy, { print: '2027-06-01', podcast: '2027-08-20', online: '2027-09-17' });
  assert.equal(w.prepBy, '2027-09-24');
  assert.throws(() => saveLeadTimes(data, { printMonths: 0 }), /print/i);
  assert.throws(() => saveLeadTimes(data, { podcastWeeks: 2.5 }), /podcast/i);
});

test('the list gives windows that overlap the range, soonest first, narrowed by brand', () => {
  const data = fresh();
  addSeason(data, adhd(), opts);
  addSeason(data, adhd({ name: 'NCW', start: '2027-03-15', end: '2027-03-21' }), opts);
  addSeason(data, adhd({ name: 'Launch', start: '2027-02-01', end: '2027-02-01', kind: 'launch', brandIds: ['b2'] }), opts);
  assert.deepEqual(listSeasons(data, { from: '2027-01-01', to: '2027-12-31' }).map((w) => w.name), ['Launch', 'NCW', 'ADHD Awareness Month']);
  assert.deepEqual(listSeasons(data, { from: '2027-03-20', to: '2027-04-30' }).map((w) => w.name), ['NCW']);
  assert.deepEqual(listSeasons(data, { from: '2027-01-01', to: '2027-12-31', brandId: 'b2' }).map((w) => w.name), ['Launch']);
});

test('edit changes only what is given; remove takes the window away', () => {
  const data = fresh();
  const w = addSeason(data, adhd(), opts);
  assert.equal(editSeason(data, w.id, { notes: 'Pitch the ADHD-at-work angle' }, opts).start, '2027-10-01');
  assert.throws(() => editSeason(data, 'nope', {}, opts), (e) => e.status === 404);
  removeSeason(data, w.id);
  assert.deepEqual(data.seasons, []);
  assert.throws(() => removeSeason(data, w.id), (e) => e.status === 404);
});
