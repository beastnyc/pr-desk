import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addContact, editContact, pitchWarnings, ROLES, CONTACT_GROUPS, contactGroup } from '../contacts.js';
import { InputError } from '../errors.js';

const NOW = new Date('2026-12-21T15:00:00Z');
const fresh = () => ({ contacts: [], angles: [], pitches: [], coverage: [] });
let n = 0;
const opts = { now: () => NOW, newId: () => `c${++n}` };

test('adds a contact with trimmed fields and timestamps', () => {
  const data = fresh();
  const c = addContact(data, { name: '  Ana Reyes ', outlet: 'The Cut', role: 'journalist', email: 'ana@example.com', beats: ['ADHD', ' crafts '] }, opts);
  assert.equal(c.name, 'Ana Reyes');
  assert.equal(c.outlet, 'The Cut');
  assert.deepEqual(c.beats, ['ADHD', 'crafts']);
  assert.equal(c.doNotContact, false);
  assert.equal(c.createdAt, NOW.toISOString());
  assert.equal(c.updatedAt, NOW.toISOString());
  assert.deepEqual(data.contacts, [c]);
});

test('a name is required', () => {
  assert.throws(() => addContact(fresh(), { name: '  ', role: 'editor' }, opts), (e) => e instanceof InputError && e.status === 400 && /name/i.test(e.message));
});

test('role must be one of the known roles', () => {
  assert.deepEqual(ROLES, ['journalist', 'podcast host', 'editor', 'newsletter', 'event', 'creator', 'community partner', 'policymaker or institution', 'team']);
  assert.throws(() => addContact(fresh(), { name: 'X', role: 'influencer' }, opts), /role/i);
});

test('an email that is not an address is refused', () => {
  assert.throws(() => addContact(fresh(), { name: 'X', role: 'editor', email: 'nope' }, opts), /email/i);
});

test('the same email cannot be added twice', () => {
  const data = fresh();
  addContact(data, { name: 'A', role: 'editor', email: 'a@example.com' }, opts);
  assert.throws(() => addContact(data, { name: 'B', role: 'editor', email: 'A@Example.com' }, opts), (e) => e.status === 409);
});

test('edit changes only the given fields and bumps updatedAt', () => {
  const data = fresh();
  const c = addContact(data, { name: 'A', role: 'editor', outlet: 'Old' }, opts);
  const later = new Date('2026-12-22T10:00:00Z');
  const edited = editContact(data, c.id, { outlet: 'New', doNotContact: true }, { now: () => later });
  assert.equal(edited.name, 'A');
  assert.equal(edited.outlet, 'New');
  assert.equal(edited.doNotContact, true);
  assert.equal(edited.createdAt, NOW.toISOString());
  assert.equal(edited.updatedAt, later.toISOString());
});

test('editing an unknown contact is a 404', () => {
  assert.throws(() => editContact(fresh(), 'missing', { name: 'x' }, opts), (e) => e.status === 404);
});

test('warns when a contact is marked do-not-contact', () => {
  const data = fresh();
  const c = addContact(data, { name: 'A', role: 'editor', doNotContact: true }, opts);
  assert.deepEqual(pitchWarnings(data, c.id, NOW).map((w) => w.code), ['do-not-contact']);
});

test('warns when this person or outlet was pitched in the last 30 days', () => {
  const data = fresh();
  const a = addContact(data, { name: 'A', role: 'editor', outlet: 'The Cut' }, opts);
  const b = addContact(data, { name: 'B', role: 'journalist', outlet: 'the cut ' }, opts);
  const c = addContact(data, { name: 'C', role: 'journalist', outlet: 'Wired' }, opts);
  data.pitches.push({ id: 'p1', contactId: a.id, status: 'sent', sentAt: '2026-12-01T12:00:00Z' });
  const forA = pitchWarnings(data, a.id, NOW);
  assert.deepEqual(forA.map((w) => w.code), ['recent-pitch']);
  assert.match(forA[0].message, /A at The Cut/);
  assert.deepEqual(pitchWarnings(data, b.id, NOW).map((w) => w.code), ['recent-outlet-pitch']);
  assert.deepEqual(pitchWarnings(data, c.id, NOW), []);
});

test('a pitch sent more than 30 days ago, or never sent, raises no warning', () => {
  const data = fresh();
  const a = addContact(data, { name: 'A', role: 'editor', outlet: 'X' }, opts);
  data.pitches.push({ id: 'p1', contactId: a.id, status: 'sent', sentAt: '2026-11-20T12:00:00Z' });
  data.pitches.push({ id: 'p2', contactId: a.id, status: 'draft' });
  assert.deepEqual(pitchWarnings(data, a.id, NOW), []);
});

test('people and partners: creators, community partners, policymakers and team join the press types', () => {
  const data = fresh();
  for (const role of ['creator', 'community partner', 'policymaker or institution', 'team']) {
    assert.equal(addContact(data, { name: role, role }, opts).role, role);
  }
  assert.deepEqual(Object.keys(CONTACT_GROUPS), ['press', 'creators', 'community', 'public', 'internal']);
  assert.deepEqual(CONTACT_GROUPS.press, ['journalist', 'podcast host', 'editor', 'newsletter', 'event']);
  assert.deepEqual(Object.values(CONTACT_GROUPS).flat().sort(), [...ROLES].sort());
  assert.equal(contactGroup('editor'), 'press');
  assert.equal(contactGroup('creator'), 'creators');
  assert.equal(contactGroup('community partner'), 'community');
  assert.equal(contactGroup('policymaker or institution'), 'public');
  assert.equal(contactGroup('team'), 'internal');
});

test('an old press contact keeps its type when edited, and do-not-contact still warns for a new type', () => {
  const data = fresh();
  const old = addContact(data, { name: 'Ana', role: 'journalist' }, opts);
  assert.equal(editContact(data, old.id, { notes: 'met at a panel' }, opts).role, 'journalist');
  const creator = addContact(data, { name: 'Kai', role: 'creator', doNotContact: true }, opts);
  assert.deepEqual(pitchWarnings(data, creator.id, NOW).map((w) => w.code), ['do-not-contact']);
});
