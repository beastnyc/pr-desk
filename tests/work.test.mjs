import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWork, editWork, listWork, WORK_TYPES, WORK_STATUSES, PARTS } from '../work.js';

const now = () => new Date('2026-12-21T20:00:00Z');
let n = 0;
const opts = { now, newId: () => `w${++n}` };
const world = () => ({ brands: [{ id: 'b1', name: 'Bianca East' }], contacts: [{ id: 'c1', name: 'Sam' }], work: [] });

test('each type belongs to one of the 15 parts', () => {
  assert.equal(WORK_TYPES['press release'], 'media');
  assert.equal(WORK_TYPES['op-ed'], 'thought');
  assert.equal(WORK_TYPES.keynote, 'thought');
  assert.equal(WORK_TYPES.collaboration, 'creators');
  assert.equal(WORK_TYPES['community initiative'], 'community');
  assert.equal(WORK_TYPES.advocacy, 'public');
  assert.equal(WORK_TYPES['team update'], 'internal');
  assert.equal(WORK_TYPES.campaign, 'digital');
  for (const part of Object.values(WORK_TYPES)) assert.ok(PARTS[part], part);
  assert.deepEqual(WORK_STATUSES, ['idea', 'planning', 'in progress', 'pitched', 'done', 'dropped']);
});

test('you add a work item; its part comes from its type', () => {
  const data = world();
  const w = addWork(data, { type: 'op-ed', title: ' Why I stopped niching ', brandId: 'b1', due: '2027-01-10', contactIds: ['c1'], terms: ['Cascade Synthesis'] }, opts);
  assert.equal(w.part, 'thought');
  assert.equal(w.title, 'Why I stopped niching');
  assert.equal(w.status, 'idea');
  assert.equal(w.draftedBy, 'bianca');
  assert.deepEqual(w.contactIds, ['c1']);
  assert.deepEqual(w.terms, ['Cascade Synthesis']);
});

test('bad input is refused', () => {
  const data = world();
  assert.throws(() => addWork(data, { type: 'skywriting', title: 'x' }, opts), { status: 400 });
  assert.throws(() => addWork(data, { type: 'op-ed', title: '' }, opts), { status: 400 });
  assert.throws(() => addWork(data, { type: 'op-ed', title: 'x', brandId: 'nope' }, opts), { status: 400 });
  assert.throws(() => addWork(data, { type: 'op-ed', title: 'x', due: 'soon' }, opts), { status: 400 });
  assert.throws(() => addWork(data, { type: 'op-ed', title: 'x', contactIds: ['ghost'] }, opts), { status: 400 });
  assert.throws(() => addWork(data, { type: 'op-ed', title: 'x', status: 'vibes' }, opts), { status: 400 });
});

test('Margot\'s items are labelled hers and always start as ideas', () => {
  const data = world();
  const w = addWork(data, { type: 'keynote', title: 'Cascade Synthesis talk', status: 'done' }, { ...opts, by: 'margot' });
  assert.equal(w.draftedBy, 'margot');
  assert.equal(w.status, 'idea');
});

test('editing changes only what is sent; the part follows a new type', () => {
  const data = world();
  const w = addWork(data, { type: 'op-ed', title: 'x' }, opts);
  editWork(data, w.id, { status: 'in progress', type: 'keynote' }, { now });
  assert.equal(w.status, 'in progress');
  assert.equal(w.part, 'thought');
  editWork(data, w.id, { type: 'advocacy' }, { now });
  assert.equal(w.part, 'public');
  assert.equal(w.title, 'x');
  assert.throws(() => editWork(data, 'nope', {}, { now }), { status: 404 });
});

test('the list filters by part and brand, open work first by due date', () => {
  const data = world();
  addWork(data, { type: 'op-ed', title: 'late', due: '2027-03-01' }, opts);
  addWork(data, { type: 'op-ed', title: 'soon', due: '2027-01-01', brandId: 'b1' }, opts);
  addWork(data, { type: 'op-ed', title: 'finished', status: 'done' }, opts);
  addWork(data, { type: 'advocacy', title: 'policy' }, opts);
  assert.deepEqual(listWork(data, { part: 'thought' }).map((w) => w.title), ['soon', 'late', 'finished']);
  assert.deepEqual(listWork(data, { brandId: 'b1' }).map((w) => w.title), ['soon']);
});
