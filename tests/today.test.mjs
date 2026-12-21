import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkingDays, todayOf, markFollowedUp } from '../today.js';
import { addPitch, approvePitch, setStatus, undoStatus } from '../pitches.js';

const at = (iso) => () => new Date(iso);

function world() {
  const data = { brands: [], contacts: [], angles: [], pitches: [], coverage: [] };
  data.brands.push({ id: 'b1', name: 'Bianca East', kind: 'personal' }, { id: 'b2', name: 'My Hyperfix', kind: 'project' });
  data.contacts.push({ id: 'c1', name: 'Sam', outlet: 'Daily', email: 'sam@example.com' });
  return data;
}
function sentPitch(data, sentOn, brandId = 'b1') {
  const { pitch } = addPitch(data, { contactId: 'c1', brandId, subject: 'S', body: 'B' }, { now: at('2026-12-01T10:00:00Z') });
  approvePitch(data, pitch.id);
  setStatus(data, pitch.id, { status: 'sent', sentOn });
  return pitch;
}

test('working days skip weekends', () => {
  assert.equal(addWorkingDays('2026-12-21', 5), '2026-12-28'); // Mon -> next Mon
  assert.equal(addWorkingDays('2026-12-24', 5), '2026-12-31'); // Thu -> Thu
  assert.equal(addWorkingDays('2026-12-26', 1), '2026-12-28'); // Sat -> Mon
});

test('marking sent sets a follow-up 5 working days later', () => {
  const data = world();
  const p = sentPitch(data, '2026-12-18'); // Friday
  assert.equal(p.followUpOn, '2026-12-25');
  assert.equal(p.followUps, 0);
});

test('a follow-up shows on Today on its day, not before', () => {
  const data = world();
  sentPitch(data, '2026-12-18');
  assert.equal(todayOf(data, { today: '2026-12-24' }).followUpsDue.length, 0);
  assert.equal(todayOf(data, { today: '2026-12-25' }).followUpsDue.length, 1);
  assert.equal(todayOf(data, { today: '2026-12-29' }).followUpsDue.length, 1);
});

test('one follow-up per pitch, then it is offered for closing 7 days later', () => {
  const data = world();
  const p = sentPitch(data, '2026-12-18');
  markFollowedUp(data, p.id, { on: '2026-12-28' });
  assert.equal(p.followUps, 1);
  assert.equal(p.followUpOn, '2027-01-04');
  assert.equal(todayOf(data, { today: '2026-12-30' }).followUpsDue.length, 0);
  assert.throws(() => markFollowedUp(data, p.id, { on: '2026-12-29' }), { status: 409 });
  const later = todayOf(data, { today: '2027-01-04' });
  assert.equal(later.followUpsDue.length, 0);
  assert.equal(later.noReplyDue.length, 1);
});

test('followed up needs a date and a sent pitch', () => {
  const data = world();
  const p = sentPitch(data, '2026-12-18');
  assert.throws(() => markFollowedUp(data, p.id, {}), { status: 400 });
  const { pitch: draft } = addPitch(data, { contactId: 'c1', brandId: 'b1', subject: 'S', body: 'B' });
  assert.throws(() => markFollowedUp(data, draft.id, { on: '2026-12-28' }), { status: 409 });
});

test('undo takes back a follow-up, and undoing Sent clears the follow-up date', () => {
  const data = world();
  const p = sentPitch(data, '2026-12-18');
  markFollowedUp(data, p.id, { on: '2026-12-28' });
  undoStatus(data, p.id);
  assert.equal(p.status, 'sent');
  assert.equal(p.followUps, 0);
  assert.equal(p.followUpOn, '2026-12-25');
  undoStatus(data, p.id);
  assert.equal(p.status, 'ready');
  assert.equal(p.followUpOn, null);
});

test('Today lists ready pitches and replies waiting, filtered by brand', () => {
  const data = world();
  const { pitch: r } = addPitch(data, { contactId: 'c1', brandId: 'b2', subject: 'S', body: 'B' });
  approvePitch(data, r.id);
  const s = sentPitch(data, '2026-12-18');
  setStatus(data, s.id, { status: 'replied' });
  const all = todayOf(data, { today: '2026-12-28' });
  assert.deepEqual([all.readyToSend.length, all.repliesWaiting.length], [1, 1]);
  assert.equal(all.readyToSend[0].contact.name, 'Sam');
  assert.equal(all.readyToSend[0].brand.name, 'My Hyperfix');
  const mine = todayOf(data, { today: '2026-12-28', brandId: 'b1' });
  assert.deepEqual([mine.readyToSend.length, mine.repliesWaiting.length], [0, 1]);
});

test('Today cards carry the contact\'s links', () => {
  const data = world();
  data.contacts[0].links = ['https://example.com/form'];
  const p = sentPitch(data, '2026-12-18');
  assert.deepEqual(todayOf(data, { today: '2026-12-28' }).followUpsDue[0].contact.links, ['https://example.com/form']);
  assert.ok(p);
});

test('event follow-ups land in Today once the date comes, until you follow up; a crisis pauses them', async () => {
  const { addEvent, markEventFollowedUp } = await import('../events.js');
  const data = { brands: [{ id: 'b1', name: 'B', status: 'live' }], pitches: [], contacts: [], crises: [] };
  const o = { now: () => new Date('2026-12-01T12:00:00Z'), newId: () => `ev${Math.random()}` };
  const due = addEvent(data, { title: 'Panel', date: '2026-12-10', role: 'panelist', brandId: 'b1' }, o);
  addEvent(data, { title: 'Not yet', date: '2026-12-30', role: 'speaker' }, o);
  assert.deepEqual(todayOf(data, { today: '2026-12-21' }).eventFollowUps.map((e) => e.title), ['Panel']);
  assert.deepEqual(todayOf(data, { today: '2026-12-21', brandId: 'zzz' }).eventFollowUps, []);
  data.crises.push({ id: 'c', status: 'open', title: 'x' });
  assert.deepEqual(todayOf(data, { today: '2026-12-21' }).eventFollowUps, []);
  data.crises = [];
  markEventFollowedUp(data, due.id, o);
  assert.deepEqual(todayOf(data, { today: '2026-12-21' }).eventFollowUps, []);
});
