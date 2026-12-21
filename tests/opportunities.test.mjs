import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addOpportunity, openOpportunities, useOpportunity, dismissOpportunity, noteOpportunity, IDEA_FORMATS, MAX_PER_DAY } from '../opportunities.js';

const now = () => new Date('2026-12-21T14:00:00Z');
const opts = { now, today: '2026-12-21' };
function world() {
  return {
    brands: [{ id: 'b1', name: 'Bianca East', kind: 'personal' }, { id: 'b2', name: 'My Hyperfix', kind: 'project' }],
    contacts: [{ id: 'c9', name: 'No Thanks', outlet: 'Nope', role: 'editor', email: 'no@example.com', doNotContact: true, links: [], beats: [], notes: '' }],
    angles: [{ id: 'a1', brandId: 'b1', title: 'Lifelong amateur' }],
    pitches: [], coverage: [], opportunities: [],
  };
}
const find = (n = 1, extra = {}) => ({
  source: 'bluesky', sourceUrl: `https://bsky.app/profile/x/post/${n}`, title: `Seeking makers who learn in public ${n}`,
  request: 'Writing about adults learning new crafts. DM or email.', outlet: 'The Daily Edit', requester: 'Sam Rivera',
  role: 'journalist', brandId: 'b1', angleId: 'a1', whyFit: 'Matches your amateur angle', deadline: '2026-12-30',
  contact: { kind: 'email', value: 'sam@example.com' }, ...extra,
});

test('Margot can file a find with a source link, a brand and a way to reach them', () => {
  const data = world();
  const o = addOpportunity(data, find(), opts);
  assert.equal(o.status, 'new');
  assert.equal(o.foundOn, '2026-12-21');
  assert.equal(data.opportunities.length, 1);
});

test('a find without a real https source link or a contact route is refused', () => {
  const data = world();
  assert.throws(() => addOpportunity(data, find(1, { sourceUrl: '' }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(1, { sourceUrl: 'javascript:alert(1)' }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(1, { contact: null }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(1, { contact: { kind: 'email', value: 'not-an-email' } }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(1, { contact: { kind: 'form', value: 'http://x.com' } }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(1, { brandId: 'nope' }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(1, { source: 'carrier pigeon' }), opts), { status: 400 });
});

test('the same link twice is refused as already seen', () => {
  const data = world();
  addOpportunity(data, find(1), opts);
  assert.throws(() => addOpportunity(data, find(1), opts), { status: 409 });
});

test('finds for someone marked do not contact are refused', () => {
  const data = world();
  assert.throws(() => addOpportunity(data, find(1, { contact: { kind: 'email', value: 'NO@example.com' } }), opts), { status: 409 });
});

test(`at most ${MAX_PER_DAY} finds a day`, () => {
  const data = world();
  for (let i = 1; i <= MAX_PER_DAY; i += 1) addOpportunity(data, find(i), opts);
  assert.throws(() => addOpportunity(data, find(99), opts), { status: 429 });
  assert.doesNotThrow(() => addOpportunity(data, find(100), { now, today: '2026-12-22' }));
});

test('open finds hide dismissed, used and past-deadline ones, soonest deadline first, by brand', () => {
  const data = world();
  addOpportunity(data, find(1, { deadline: '2026-12-29' }), opts);
  addOpportunity(data, find(2, { deadline: '2026-12-20' }), opts);
  addOpportunity(data, find(3, { deadline: '' }), opts);
  const d = addOpportunity(data, find(4, { deadline: '2026-12-23' }), opts);
  addOpportunity(data, find(5, { brandId: 'b2', angleId: '' }), opts);
  dismissOpportunity(data, d.id, opts);
  const open = openOpportunities(data, { today: '2026-12-21' });
  assert.deepEqual(open.map((o) => o.sourceUrl.at(-1)), ['1', '5', '3']);
  assert.equal(open[0].brand.name, 'Bianca East');
  assert.equal(openOpportunities(data, { today: '2026-12-21', brandId: 'b2' }).length, 1);
});

test('Use makes a pitch for that brand and angle, adding the contact once', () => {
  const data = world();
  const o = addOpportunity(data, find(1), opts);
  const { pitch } = useOpportunity(data, o.id, opts);
  assert.equal(pitch.brandId, 'b1');
  assert.equal(pitch.angleId, 'a1');
  assert.equal(pitch.status, 'idea');
  assert.equal(pitch.opportunityId, o.id);
  assert.equal(pitch.sourceUrl, 'https://bsky.app/profile/x/post/1');
  assert.equal(pitch.margotNote, 'Matches your amateur angle');
  const contact = data.contacts.find((c) => c.id === pitch.contactId);
  assert.equal(contact.email, 'sam@example.com');
  assert.equal(contact.outlet, 'The Daily Edit');
  assert.equal(o.status, 'used');
  assert.equal(o.pitchId, pitch.id);
  assert.throws(() => useOpportunity(data, o.id, opts), { status: 409 });
  const again = addOpportunity(data, find(2), opts);
  useOpportunity(data, again.id, opts);
  assert.equal(data.contacts.filter((c) => c.email === 'sam@example.com').length, 1);
});

test('Margot\'s pre-written draft comes through labelled, and still needs your approval', () => {
  const data = world();
  const o = addOpportunity(data, find(1, { draftSubject: 'Learning in public', draftBody: 'Hi Sam, ...' }), opts);
  const { pitch } = useOpportunity(data, o.id, opts);
  assert.equal(pitch.status, 'draft');
  assert.equal(pitch.draftedBy, 'margot');
  assert.equal(pitch.approvedFingerprint, null);
});

test('a find reached by a form becomes a contact with that link and no email', () => {
  const data = world();
  const o = addOpportunity(data, find(1, { role: 'podcast host', outlet: 'Curious Minds', requester: '', contact: { kind: 'form', value: 'https://curiousminds.example/guests' } }), opts);
  const { pitch } = useOpportunity(data, o.id, opts);
  const contact = data.contacts.find((c) => c.id === pitch.contactId);
  assert.equal(contact.name, 'Curious Minds');
  assert.equal(contact.email, '');
  assert.deepEqual(contact.links, ['https://curiousminds.example/guests']);
});

test('a find from an email digest uses the email reference instead of a link, and repeats are caught', () => {
  const data = world();
  const email = { source: 'email', sourceUrl: '', sourceRef: 'email:<m1@example.com>#1' };
  const o = addOpportunity(data, find(1, email), opts);
  assert.equal(o.sourceUrl, null);
  assert.equal(o.sourceRef, 'email:<m1@example.com>#1');
  assert.throws(() => addOpportunity(data, find(2, email), opts), { status: 409 });
  assert.throws(() => addOpportunity(data, find(3, { source: 'email', sourceUrl: '', sourceRef: '' }), opts), { status: 400 });
  assert.throws(() => addOpportunity(data, find(4, { source: 'web', sourceUrl: '', sourceRef: 'email:<x>#1' }), opts), { status: 400 });
});

const extras = {
  requirements: ['Online, 30 minutes', 'Abstract up to 300 words', ' ', 'Speakers must be autistic'],
  ideas: [
    { format: 'talk', title: 'Learning in public with an AuDHD brain', pitch: 'Why half-built work is worth sharing.' },
    { format: 'workshop', title: 'Build a personal site by hand in 60 minutes', pitch: 'Everyone leaves with a live page.' },
  ],
};

test('a find can carry its requirements and Margot\'s ideas for what you could propose', () => {
  const data = world();
  const o = addOpportunity(data, find(1, extras), opts);
  assert.deepEqual(o.requirements, ['Online, 30 minutes', 'Abstract up to 300 words', 'Speakers must be autistic']);
  assert.equal(o.ideas.length, 2);
  assert.deepEqual(o.ideas[0], { format: 'talk', title: 'Learning in public with an AuDHD brain', pitch: 'Why half-built work is worth sharing.', terms: [] });
  const plain = addOpportunity(data, find(2), opts);
  assert.deepEqual(plain.requirements, []);
  assert.deepEqual(plain.ideas, []);
});

test('ideas need a known format and a title; lists are capped', () => {
  assert.ok(IDEA_FORMATS.includes('talk') && IDEA_FORMATS.includes('workshop') && IDEA_FORMATS.includes('episode'));
  assert.throws(() => addOpportunity(world(), find(1, { ideas: [{ format: 'interpretive dance', title: 'x' }] }), opts), { status: 400 });
  assert.throws(() => addOpportunity(world(), find(1, { ideas: [{ format: 'talk', title: '' }] }), opts), { status: 400 });
  const many = addOpportunity(world(), find(1, {
    requirements: Array.from({ length: 20 }, (_, i) => `Rule ${i}`),
    ideas: Array.from({ length: 9 }, (_, i) => ({ format: 'talk', title: `Idea ${i}` })),
  }), opts);
  assert.equal(many.requirements.length, 10);
  assert.equal(many.ideas.length, 5);
});

test('Margot can add requirements and ideas to a find she already filed, until you act on it', () => {
  const data = world();
  const o = addOpportunity(data, find(1), opts);
  const noted = noteOpportunity(data, o.id, extras, { now });
  assert.equal(noted.requirements.length, 3);
  assert.equal(noted.ideas.length, 2);
  assert.equal(noted.request, o.request, 'other fields are left alone');
  dismissOpportunity(data, o.id, { now });
  assert.throws(() => noteOpportunity(data, o.id, extras, { now }), { status: 409 });
  assert.throws(() => noteOpportunity(data, 'nope', extras, { now }), { status: 404 });
});

test('an idea can name the research terms it is built on', () => {
  const o = addOpportunity(world(), find(1, { ideas: [{ format: 'talk', title: 'When ideas chain', terms: ['Cascade Synthesis', ' ', 'Infinite-tabs paralysis', 'a', 'b', 'c'] }] }), opts);
  assert.deepEqual(o.ideas[0].terms, ['Cascade Synthesis', 'Infinite-tabs paralysis', 'a']);
  const plain = addOpportunity(world(), find(2, { ideas: [{ format: 'talk', title: 'Plain' }] }), opts);
  assert.deepEqual(plain.ideas[0].terms, []);
});
