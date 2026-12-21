import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STEPS, openCrisis, updateCrisis, logEntry, closeCrisis, crisisView,
  addStatement, editStatement, approveStatement, useStatement, addMargotStatement,
  addTellFirst, removeTellFirst,
} from '../crisis.js';
import { todayOf } from '../today.js';

let t = 0;
const now = () => new Date(Date.UTC(2026, 11, 21, 12, 0, t++));
const world = () => ({ brands: [{ id: 'b1', name: 'Bianca East' }], contacts: [], angles: [], pitches: [], coverage: [], opportunities: [] });

test('the six steps, in order', () => {
  assert.deepEqual(STEPS.map((s) => s.key), ['pause', 'facts', 'holding', 'tell', 'respond', 'review']);
});

test('a crisis opens with a title, only one at a time, and can be closed with a review', () => {
  const data = world();
  assert.throws(() => openCrisis(data, { title: '' }, { now }), { status: 400 });
  const c = openCrisis(data, { title: 'Comment taken out of context', brandId: 'b1' }, { now });
  assert.equal(c.status, 'open');
  assert.throws(() => openCrisis(data, { title: 'Another' }, { now }), { status: 409 });
  updateCrisis(data, c.id, { facts: 'What was said, when, where', steps: { pause: true, facts: true } }, { now });
  assert.deepEqual([c.facts, c.steps.pause, c.steps.facts, c.steps.holding], ['What was said, when, where', true, true, false]);
  assert.throws(() => updateCrisis(data, c.id, { steps: { nope: true } }, { now }), { status: 400 });
  closeCrisis(data, c.id, { review: 'Answer faster next time' }, { now });
  assert.equal(c.status, 'closed');
  assert.equal(c.review, 'Answer faster next time');
  assert.equal(c.steps.review, true);
  assert.doesNotThrow(() => openCrisis(data, { title: 'Later one' }, { now }));
});

test('the log keeps its order and its entries cannot be changed', () => {
  const data = world();
  const c = openCrisis(data, { title: 'X' }, { now });
  logEntry(data, c.id, { kind: 'press-question', text: 'Reporter A asked for comment' }, { now });
  logEntry(data, c.id, { kind: 'note', text: 'Spoke to lawyer' }, { now });
  assert.throws(() => logEntry(data, c.id, { kind: 'gossip', text: 'x' }, { now }), { status: 400 });
  assert.throws(() => logEntry(data, c.id, { kind: 'note', text: '' }, { now }), { status: 400 });
  assert.deepEqual(c.log.map((e) => e.kind), ['opened', 'press-question', 'note']);
  assert.ok(c.log.every((e, i) => i === 0 || e.at >= c.log[i - 1].at));
  closeCrisis(data, c.id, {}, { now });
  assert.throws(() => logEntry(data, c.id, { kind: 'note', text: 'late' }, { now }), { status: 409 });
});

test('only an approved statement can be used, and editing it clears the approval', () => {
  const data = world();
  const c = openCrisis(data, { title: 'X' }, { now });
  const s = addStatement(data, { title: 'General holding line', text: 'I am aware and will share more soon.', brandId: 'b1' }, { now });
  assert.equal(s.status, 'draft');
  assert.throws(() => useStatement(data, s.id, { crisisId: c.id }, { now }), { status: 409 });
  approveStatement(data, s.id, { now });
  assert.equal(s.status, 'approved');
  editStatement(data, s.id, { text: 'Changed words.' }, { now });
  assert.equal(s.status, 'draft');
  assert.equal(s.approvedFingerprint, null);
  assert.throws(() => useStatement(data, s.id, { crisisId: c.id }, { now }), { status: 409 });
  approveStatement(data, s.id, { now });
  useStatement(data, s.id, { crisisId: c.id }, { now });
  assert.equal(c.log.at(-1).kind, 'statement');
  assert.equal(c.log.at(-1).text, 'Changed words.');
  assert.equal(c.steps.holding, true);
});

test('Margot can draft a statement, labelled, never approved', () => {
  const data = world();
  const s = addMargotStatement(data, { title: 'Draft', text: 'Words', status: 'approved', approvedFingerprint: 'x' }, { now });
  assert.deepEqual([s.status, s.draftedBy, s.approvedFingerprint], ['draft', 'margot', null]);
});

test('tell-first list: add, tell during a crisis (logged), remove', () => {
  const data = world();
  const p = addTellFirst(data, { name: 'Mom', how: 'call' }, { now });
  assert.throws(() => addTellFirst(data, { name: '' }, { now }), { status: 400 });
  const c = openCrisis(data, { title: 'X' }, { now });
  logEntry(data, c.id, { kind: 'told', text: p.name }, { now });
  assert.equal(c.log.at(-1).kind, 'told');
  assert.equal(c.steps.tell, true);
  removeTellFirst(data, p.id);
  assert.equal(crisisView(data).tellFirst.length, 0);
});

test('while a crisis is open, follow-ups are paused on Today', () => {
  const data = world();
  data.contacts.push({ id: 'c1', name: 'Sam', email: 's@example.com' });
  data.pitches.push({ id: 'p1', contactId: 'c1', brandId: 'b1', status: 'sent', followUpOn: '2026-12-20', followUps: 0, subject: 'S', body: 'B', history: [], updatedAt: '2026-12-01T00:00:00Z' });
  assert.equal(todayOf(data, { today: '2026-12-21' }).followUpsDue.length, 1);
  const c = openCrisis(data, { title: 'Bad week' }, { now });
  const paused = todayOf(data, { today: '2026-12-21' });
  assert.equal(paused.followUpsDue.length, 0);
  assert.equal(paused.paused.title, 'Bad week');
  closeCrisis(data, c.id, {}, { now });
  assert.equal(todayOf(data, { today: '2026-12-21' }).followUpsDue.length, 1);
});

test('the view shows the open crisis, past ones newest first, statements and the list', () => {
  const data = world();
  const a = openCrisis(data, { title: 'First' }, { now }); closeCrisis(data, a.id, {}, { now });
  const b = openCrisis(data, { title: 'Second' }, { now }); closeCrisis(data, b.id, {}, { now });
  openCrisis(data, { title: 'Now' }, { now });
  const v = crisisView(data);
  assert.equal(v.open.title, 'Now');
  assert.deepEqual(v.closed.map((c) => c.title), ['Second', 'First']);
});
