import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addContact } from '../contacts.js';
import { addAngle, editAngle } from '../angles.js';
import { addPitch, editPitch, setStatus, undoStatus, mailtoFor, boardOf, STATUSES } from '../pitches.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `id${++n}` };
function fresh() {
  const data = { contacts: [], angles: [], pitches: [], coverage: [] };
  const ana = addContact(data, { name: 'Ana', role: 'journalist', outlet: 'The Cut', email: 'ana@example.com' }, opts);
  const mo = addContact(data, { name: 'Mo', role: 'podcast host' }, opts);
  return { data, ana, mo };
}

test('statuses run in the spec order', () => {
  assert.deepEqual(STATUSES, ['idea', 'draft', 'ready', 'sent', 'replied', 'booked', 'declined', 'no-reply']);
});

test('angles need a project and a title, and can be edited', () => {
  const { data } = fresh();
  assert.throws(() => addAngle(data, { title: 'x' }, opts), /project/i);
  assert.throws(() => addAngle(data, { project: 'My Hyperfix' }, opts), /title/i);
  const a = addAngle(data, { project: ' My Hyperfix ', title: 'ADHD and the hobby graveyard', hook: 'Why we quit', proofPoints: ['10k users', ' '] }, opts);
  assert.equal(a.project, 'My Hyperfix');
  assert.deepEqual(a.proofPoints, ['10k users']);
  assert.equal(editAngle(data, a.id, { hook: 'New hook' }, opts).hook, 'New hook');
  assert.throws(() => editAngle(data, 'nope', {}, opts), (e) => e.status === 404);
});

test('a pitch needs a real contact and a project; with no body it starts as an idea', () => {
  const { data, ana } = fresh();
  assert.throws(() => addPitch(data, { contactId: 'nope', project: 'Bianca East' }, opts), (e) => e.status === 400 && /contact/i.test(e.message));
  assert.throws(() => addPitch(data, { contactId: ana.id }, opts), /project/i);
  const { pitch, warnings } = addPitch(data, { contactId: ana.id, project: 'Bianca East' }, opts);
  assert.equal(pitch.status, 'idea');
  assert.equal(pitch.draftedBy, 'bianca');
  assert.deepEqual(pitch.history, [{ status: 'idea', at: NOW.toISOString() }]);
  assert.deepEqual(warnings, []);
});

test('a pitch with subject and body starts as a draft', () => {
  const { data, ana } = fresh();
  const { pitch } = addPitch(data, { contactId: ana.id, project: 'Bianca East', subject: 'Hi', body: 'Story idea' }, opts);
  assert.equal(pitch.status, 'draft');
});

test('an unknown angle is refused', () => {
  const { data, ana } = fresh();
  assert.throws(() => addPitch(data, { contactId: ana.id, project: 'X', angleId: 'nope' }, opts), /angle/i);
});

test('creating a pitch returns the contact warnings', () => {
  const { data, ana } = fresh();
  data.contacts[0].doNotContact = true;
  const { warnings } = addPitch(data, { contactId: ana.id, project: 'X' }, opts);
  assert.deepEqual(warnings.map((w) => w.code), ['do-not-contact']);
});

test('adding text to an idea makes it a draft; editing a ready pitch sends it back to draft', () => {
  const { data, ana } = fresh();
  const { pitch } = addPitch(data, { contactId: ana.id, project: 'X' }, opts);
  editPitch(data, pitch.id, { subject: 'S', body: 'B' }, opts);
  assert.equal(pitch.status, 'draft');
  pitch.status = 'ready';
  editPitch(data, pitch.id, { body: 'B2' }, opts);
  assert.equal(pitch.status, 'draft');
  assert.equal(pitch.history.at(-1).status, 'draft');
});

test('a sent pitch can no longer be edited', () => {
  const { data, ana } = fresh();
  const { pitch } = addPitch(data, { contactId: ana.id, project: 'X', subject: 'S', body: 'B' }, opts);
  pitch.status = 'sent';
  assert.throws(() => editPitch(data, pitch.id, { body: 'x' }, opts), (e) => e.status === 409);
});

test('status moves only along allowed steps', () => {
  const { data, ana } = fresh();
  const { pitch } = addPitch(data, { contactId: ana.id, project: 'X', subject: 'S', body: 'B' }, opts);
  assert.throws(() => setStatus(data, pitch.id, { status: 'sent' }, opts), (e) => e.status === 409);
  assert.throws(() => setStatus(data, pitch.id, { status: 'ready' }, opts), /approv/i); // only the approval gate (slice 4) sets ready
  assert.throws(() => setStatus(data, pitch.id, { status: 'banana' }, opts), (e) => e.status === 400);
  pitch.status = 'ready';
  assert.throws(() => setStatus(data, pitch.id, { status: 'sent' }, opts), /date/i);
  setStatus(data, pitch.id, { status: 'sent', sentOn: '2026-12-21' }, opts);
  assert.equal(pitch.status, 'sent');
  assert.equal(pitch.sentAt, '2026-12-21T12:00:00.000Z');
  setStatus(data, pitch.id, { status: 'replied' }, opts);
  setStatus(data, pitch.id, { status: 'booked' }, opts);
  assert.equal(pitch.status, 'booked');
  assert.deepEqual(pitch.history.map((h) => h.status), ['draft', 'sent', 'replied', 'booked']);
});

test('undo puts back the status before the last change', () => {
  const { data, ana } = fresh();
  const { pitch } = addPitch(data, { contactId: ana.id, project: 'X', subject: 'S', body: 'B' }, opts);
  pitch.status = 'ready';
  pitch.history.push({ status: 'ready', at: NOW.toISOString() });
  setStatus(data, pitch.id, { status: 'sent', sentOn: '2026-12-21' }, opts);
  undoStatus(data, pitch.id, opts);
  assert.equal(pitch.status, 'ready');
  assert.equal(pitch.sentAt, null);
  assert.deepEqual(pitch.history.map((h) => h.status), ['draft', 'ready']);
  undoStatus(data, pitch.id, opts);
  assert.equal(pitch.status, 'draft');
  assert.throws(() => undoStatus(data, pitch.id, opts), (e) => e.status === 409);
});

test('mailto link carries the address, subject and body', () => {
  const { data, ana, mo } = fresh();
  const { pitch } = addPitch(data, { contactId: ana.id, project: 'X', subject: 'Story: ADHD & hobbies', body: 'Hi Ana,\nA pitch.' }, opts);
  assert.equal(mailtoFor(data, pitch), 'mailto:ana@example.com?subject=Story%3A%20ADHD%20%26%20hobbies&body=Hi%20Ana%2C%0AA%20pitch.');
  const { pitch: noEmail } = addPitch(data, { contactId: mo.id, project: 'X', subject: 'S', body: 'B' }, opts);
  assert.equal(mailtoFor(data, noEmail), null);
});

test('board groups pitches by status with the contact attached, filterable by project', () => {
  const { data, ana, mo } = fresh();
  addPitch(data, { contactId: ana.id, project: 'My Hyperfix', subject: 'S', body: 'B' }, opts);
  addPitch(data, { contactId: mo.id, project: 'Bianca East' }, opts);
  const all = boardOf(data);
  assert.deepEqual(Object.keys(all.columns), STATUSES);
  assert.equal(all.columns.draft.length, 1);
  assert.equal(all.columns.draft[0].contact.name, 'Ana');
  assert.equal(all.columns.draft[0].mailto.startsWith('mailto:ana@example.com'), true);
  assert.equal(all.columns.idea.length, 1);
  assert.deepEqual(all.projects, ['Bianca East', 'My Hyperfix']);
  const hf = boardOf(data, { project: 'My Hyperfix' });
  assert.equal(hf.columns.idea.length, 0);
  assert.equal(hf.columns.draft.length, 1);
});
