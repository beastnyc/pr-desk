import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addContact } from '../contacts.js';
import { addBrand } from '../brands.js';
import { addPitch, editPitch, approvePitch, setStatus, addMargotDraft, fingerprint } from '../pitches.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `id${++n}` };
function fresh() {
  const data = { brands: [], contacts: [], angles: [], pitches: [], coverage: [] };
  const me = addBrand(data, { name: 'Bianca East', kind: 'personal' }, opts);
  const ana = addContact(data, { name: 'Ana', role: 'journalist', email: 'ana@example.com' }, opts);
  const mo = addContact(data, { name: 'Mo', role: 'editor', doNotContact: true }, opts);
  return { data, me, ana, mo };
}
const draft = (d) => addPitch(d.data, { contactId: d.ana.id, brandId: d.me.id, subject: 'S', body: 'B' }, opts).pitch;

test('approving a draft stores a fingerprint of the exact subject and body, and makes it ready', () => {
  const d = fresh();
  const p = draft(d);
  approvePitch(d.data, p.id, opts);
  assert.equal(p.status, 'ready');
  assert.equal(p.approvedFingerprint, fingerprint('S', 'B'));
  assert.equal(p.approvedAt, NOW.toISOString());
  assert.equal(p.history.at(-1).status, 'ready');
});

test('only a draft with a subject and body can be approved', () => {
  const d = fresh();
  const idea = addPitch(d.data, { contactId: d.ana.id, brandId: d.me.id }, opts).pitch;
  assert.throws(() => approvePitch(d.data, idea.id, opts), (e) => e.status === 409);
  const p = draft(d);
  approvePitch(d.data, p.id, opts);
  assert.throws(() => approvePitch(d.data, p.id, opts), (e) => e.status === 409);
  assert.throws(() => approvePitch(d.data, 'nope', opts), (e) => e.status === 404);
});

test('any edit after approval clears it and sends the pitch back to draft', () => {
  const d = fresh();
  const p = draft(d);
  approvePitch(d.data, p.id, opts);
  editPitch(d.data, p.id, { body: 'B, changed' }, opts);
  assert.equal(p.status, 'draft');
  assert.equal(p.approvedFingerprint, null);
});

test('a pitch can be marked sent only if the text still matches what was approved', () => {
  const d = fresh();
  const p = draft(d);
  approvePitch(d.data, p.id, opts);
  p.body = 'sneaky change'; // as if the file were edited by hand
  assert.throws(() => setStatus(d.data, p.id, { status: 'sent', sentOn: '2026-12-21' }, opts), /approv/i);
  p.body = 'B';
  setStatus(d.data, p.id, { status: 'sent', sentOn: '2026-12-21' }, opts);
  assert.equal(p.status, 'sent');
});

test('Margot can file a draft, labelled as hers, but it is never ready', () => {
  const d = fresh();
  const { pitch } = addMargotDraft(d.data, { contactId: d.ana.id, brandId: d.me.id, subject: 'S', body: 'B', note: 'Fits her ADHD beat' }, opts);
  assert.equal(pitch.draftedBy, 'margot');
  assert.equal(pitch.status, 'draft');
  assert.equal(pitch.margotNote, 'Fits her ADHD beat');
  assert.equal(pitch.approvedFingerprint, null);
});

test('Margot can never set a status, approval or sent date', () => {
  const d = fresh();
  const { pitch } = addMargotDraft(d.data, { contactId: d.ana.id, brandId: d.me.id, subject: 'S', body: 'B', status: 'ready', approvedFingerprint: fingerprint('S', 'B'), sentAt: '2026-12-21' }, opts);
  assert.equal(pitch.status, 'draft');
  assert.equal(pitch.approvedFingerprint, null);
  assert.equal(pitch.sentAt, null);
});

test('Margot can never draft to someone marked do not contact', () => {
  const d = fresh();
  assert.throws(() => addMargotDraft(d.data, { contactId: d.mo.id, brandId: d.me.id, subject: 'S', body: 'B' }, opts), (e) => e.status === 409 && /do not contact/i.test(e.message));
});

test('Margot needs both subject and body', () => {
  const d = fresh();
  assert.throws(() => addMargotDraft(d.data, { contactId: d.ana.id, brandId: d.me.id, subject: 'S' }, opts), (e) => e.status === 400);
});
