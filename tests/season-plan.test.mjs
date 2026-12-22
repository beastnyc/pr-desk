import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSeason, editSeason, listSeasons, getAheadOf } from '../seasons.js';
import { addWork } from '../work.js';
import { overviewOf } from '../overview.js';

const NOW = new Date('2027-01-10T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `id${++n}` };
const world = () => ({ brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }], contacts: [], angles: [], pitches: [], crises: [] });
const ncw = (data) => addSeason(data, { name: 'Neurodiversity Celebration Week', start: '2027-03-15', end: '2027-03-21', kind: 'awareness', brandIds: ['b1'] }, opts);

test('a new window has an empty plan: no angle, no ideas, nothing done', () => {
  const w = ncw(world());
  assert.deepEqual(w.plan, { angle: '', ideas: [], done: { deadline: false, print: false, podcast: false, online: false, posts: false } });
});

test('the plan saves an angle, up to 10 ideas and the done list, and leaves the rest alone', () => {
  const data = world();
  const w = ncw(data);
  editSeason(data, w.id, { plan: { angle: ' Late diagnosis at 40 ', ideas: [' A talk on masking ', '', ...Array(12).fill('x')] } }, opts);
  assert.equal(w.plan.angle, 'Late diagnosis at 40');
  assert.equal(w.plan.ideas.length, 10);
  assert.equal(w.plan.ideas[0], 'A talk on masking');
  editSeason(data, w.id, { plan: { done: { podcast: true, bogus: true } } }, opts);
  assert.equal(w.plan.angle, 'Late diagnosis at 40');
  assert.deepEqual(w.plan.done, { deadline: false, print: false, podcast: true, online: false, posts: false });
  assert.equal(w.name, 'Neurodiversity Celebration Week');
});

test('once a step is done, Get ahead stops reminding you of it', () => {
  const data = world();
  const w = ncw(data);
  assert.deepEqual(getAheadOf(data, { today: '2027-01-10' }).map((i) => i.what), ['podcast']);
  editSeason(data, w.id, { plan: { done: { podcast: true } } }, opts);
  assert.deepEqual(getAheadOf(data, { today: '2027-01-10' }), []);
});

test('each listed window says how much is tied to it', () => {
  const data = world();
  const w = ncw(data);
  addWork(data, { type: 'press release', title: 'NCW release', seasonId: w.id }, opts);
  assert.deepEqual(listSeasons(data)[0].tagged, { pitches: 0, work: 1, events: 0, stories: 0 });
});

test('the Overview counts windows in the next 12 months and how many have a plan', () => {
  const data = world();
  assert.equal(overviewOf(data, { today: '2027-01-10' }).find((c) => c.key === 'strategy').summary, '0 of 1 brand have a strategy');
  const w = ncw(data);
  addSeason(data, { name: 'ADHD Awareness Month', start: '2027-10-01', end: '2027-10-31', kind: 'awareness', brandIds: ['b1'] }, opts);
  addSeason(data, { name: 'Far away', start: '2028-03-01', kind: 'launch', brandIds: ['b1'] }, opts);
  editSeason(data, w.id, { plan: { angle: 'Late diagnosis' } }, opts);
  assert.equal(overviewOf(data, { today: '2027-01-10' }).find((c) => c.key === 'strategy').summary, '0 of 1 brand have a strategy · 2 windows ahead, 1 planned');
});
