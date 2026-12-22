import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSeason, acceptSeason, dismissSeason, listSeasons, getAheadOf, setMargotIdeas, lookAheadOf, markLookedAhead, MAX_MARGOT_SEASONS_PER_DAY } from '../seasons.js';
import { InputError } from '../errors.js';

const NOW = new Date('2027-01-10T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `id${++n}` };
const hers = { ...opts, by: 'margot' };
const world = () => ({ brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }] });
const ncw = (extra = {}) => ({ name: 'Neurodiversity Celebration Week', start: '2027-03-15', end: '2027-03-21', kind: 'awareness', brandIds: ['b1'], sourceUrl: 'https://awareness-days.co.uk/awareness-day/neurodiversity-celebration-week/2027-03-15', ...extra });
const err = (status, re) => (e) => e instanceof InputError && e.status === status && (!re || re.test(e.message));

test("Margot's windows arrive as suggestions, labelled hers, and need a source link", () => {
  const data = world();
  const w = addSeason(data, ncw(), hers);
  assert.equal(w.status, 'suggested');
  assert.equal(w.suggestedBy, 'margot');
  assert.throws(() => addSeason(data, ncw({ name: 'No source', sourceUrl: '' }), hers), err(400, /source/));
  // Bianca can still add a window with no source yet.
  assert.equal(addSeason(data, ncw({ name: 'Mine', sourceUrl: '' }), opts).status, 'accepted');
});

test('suggestions stay out of the feed, Get ahead and the Seasons list until Bianca accepts', () => {
  const data = world();
  const w = addSeason(data, ncw(), hers);
  assert.deepEqual(listSeasons(data), []);
  assert.deepEqual(getAheadOf(data, { today: '2027-01-10' }), []);
  assert.equal(listSeasons(data, { status: 'suggested' }).length, 1);
  acceptSeason(data, w.id, opts);
  assert.equal(w.status, 'accepted');
  assert.equal(listSeasons(data).length, 1);
  assert.equal(getAheadOf(data, { today: '2027-01-10' }).length, 1);
  assert.throws(() => acceptSeason(data, w.id, opts), err(409));
});

test("a dismissed suggestion stays dismissed: she can't file the same window again", () => {
  const data = world();
  const w = addSeason(data, ncw(), hers);
  dismissSeason(data, w.id, opts);
  assert.equal(w.status, 'dismissed');
  assert.throws(() => addSeason(data, ncw({ name: ' neurodiversity celebration WEEK ' }), hers), err(409));
  assert.throws(() => dismissSeason(data, w.id, opts), err(409));
});

test('Margot files at most 5 windows a day', () => {
  const data = world();
  for (let i = 0; i < MAX_MARGOT_SEASONS_PER_DAY; i++) addSeason(data, ncw({ name: `W${i}` }), hers);
  assert.throws(() => addSeason(data, ncw({ name: 'One more' }), hers), err(429));
});

test('Margot adds up to 3 ideas to an accepted window, kept apart from Bianca\'s own', () => {
  const data = world();
  const w = addSeason(data, ncw(), hers);
  assert.throws(() => setMargotIdeas(data, w.id, ['x'], opts), err(409));
  acceptSeason(data, w.id, opts);
  setMargotIdeas(data, w.id, [' Podcast: what NCW misses about adults ', '', 'Talk: masking at work', 'Post series', 'Fourth'], opts);
  assert.deepEqual(w.margotIdeas, ['Podcast: what NCW misses about adults', 'Talk: masking at work', 'Post series']);
  assert.deepEqual(w.plan.ideas, []);
});

test('the look-ahead is due once a month and lists what she has already filed and what needs ideas', () => {
  const data = world();
  const mine = addSeason(data, ncw({ name: 'ADHD Awareness Month', start: '2027-10-01', end: '2027-10-31' }), opts);
  addSeason(data, ncw(), hers);
  const look = lookAheadOf(data, { today: '2027-01-10' });
  assert.equal(look.due, true);
  assert.equal(look.until, '2028-01-10');
  assert.deepEqual(look.known.map((w) => [w.name, w.status]), [['Neurodiversity Celebration Week', 'suggested'], ['ADHD Awareness Month', 'accepted']]);
  assert.deepEqual(look.needIdeas.map((w) => w.id), [mine.id]);
  markLookedAhead(data, '2027-01-10');
  assert.equal(lookAheadOf(data, { today: '2027-01-31' }).due, false);
  assert.equal(lookAheadOf(data, { today: '2027-02-01' }).due, true);
});
