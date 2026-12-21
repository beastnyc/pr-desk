import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENT_ROLES, CHECKLISTS, addEvent, editEvent, listEvents, markEventFollowedUp } from '../events.js';
import { InputError } from '../errors.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `e${++n}` };
const fresh = () => ({ brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }], crises: [] });
const talk = (extra = {}) => ({ title: 'Autscape 2027', date: '2027-08-10', role: 'speaker', place: 'Online', brandId: 'b1', ...extra });

test('an event has a date, a role and a prep checklist that fits the role', () => {
  assert.deepEqual(EVENT_ROLES, ['speaker', 'panelist', 'host', 'attendee']);
  const data = fresh();
  const e = addEvent(data, talk({ url: 'https://autscape.org' }), opts);
  assert.equal(e.title, 'Autscape 2027');
  assert.equal(e.role, 'speaker');
  assert.equal(e.place, 'Online');
  assert.equal(e.url, 'https://autscape.org');
  assert.equal(e.status, 'planned');
  assert.deepEqual(e.checklist.map((c) => c.text), CHECKLISTS.speaker);
  assert.ok(e.checklist.every((c) => c.done === false));
  assert.deepEqual(data.events, [e]);
});

test('the follow-up date defaults to 2 working days after the event, and can be set', () => {
  assert.equal(addEvent(fresh(), talk({ date: '2027-01-08' }), opts).followUpOn, '2027-01-12');
  assert.equal(addEvent(fresh(), talk({ followUpOn: '2027-08-20' }), opts).followUpOn, '2027-08-20');
});

test('title, a real date and a known role are required; links must be https', () => {
  assert.throws(() => addEvent(fresh(), talk({ title: ' ' }), opts), (e) => e instanceof InputError && /title/i.test(e.message));
  assert.throws(() => addEvent(fresh(), talk({ date: '8/10/27' }), opts), /date/i);
  assert.throws(() => addEvent(fresh(), talk({ role: 'dj' }), opts), /Role/);
  assert.throws(() => addEvent(fresh(), talk({ url: 'http://x.com' }), opts), /https/);
});

test('you tick checklist items and can add your own', () => {
  const data = fresh();
  const e = addEvent(data, talk(), opts);
  const list = e.checklist.map((c, i) => ({ text: c.text, done: i === 0 }));
  list.push({ text: ' Book train ', done: false });
  const edited = editEvent(data, e.id, { checklist: list }, opts);
  assert.equal(edited.checklist[0].done, true);
  assert.equal(edited.checklist.at(-1).text, 'Book train');
  assert.throws(() => editEvent(data, 'nope', {}, opts), (x) => x.status === 404);
});

test('past events move to done on their own; cancelled ones stay cancelled; upcoming first, soonest first', () => {
  const data = fresh();
  addEvent(data, talk({ title: 'Later', date: '2027-03-01' }), opts);
  addEvent(data, talk({ title: 'Soon', date: '2027-01-05' }), opts);
  addEvent(data, talk({ title: 'Past', date: '2026-12-01' }), opts);
  const gone = addEvent(data, talk({ title: 'Cancelled', date: '2027-02-01' }), opts);
  editEvent(data, gone.id, { status: 'cancelled' }, opts);
  const list = listEvents(data, { today: '2026-12-21' });
  assert.deepEqual(list.map((e) => [e.title, e.state]), [['Soon', 'upcoming'], ['Later', 'upcoming'], ['Past', 'done'], ['Cancelled', 'cancelled']]);
});

test('follow-up is recorded once', () => {
  const data = fresh();
  const e = addEvent(data, talk({ date: '2026-12-01' }), opts);
  assert.equal(markEventFollowedUp(data, e.id, opts).followedUpAt, NOW.toISOString());
  assert.throws(() => markEventFollowedUp(data, e.id, opts), (x) => x.status === 409);
});
