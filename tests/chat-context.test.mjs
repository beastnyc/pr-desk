import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatContext, pitchFromChat } from '../chat-context.js';

const data = () => ({
  brands: [
    { id: 'b1', name: 'Bianca East', kind: 'personal', status: 'live', oneLine: 'Field notes from a lifelong amateur', bio: 'Essayist.', url: 'https://biancaeast.com' },
    { id: 'b2', name: 'My Hyperfix', kind: 'project', status: 'launching soon', oneLine: 'Take the web back', bio: '', url: '' },
  ],
  angles: [{ id: 'a1', brandId: 'b1', title: 'Learning in public', hook: 'Show the half-built parts.' }],
  opportunities: [
    { id: 'o1', status: 'new', brandId: 'b1', angleId: 'a1', title: 'Podcast wants guests', outlet: 'Show A', deadline: '2026-12-30', sourceUrl: 'https://a.example/1', createdAt: '2026-12-21T00:00:00Z' },
    { id: 'o2', status: 'dismissed', brandId: 'b1', title: 'Old one', createdAt: '2026-12-20T00:00:00Z' },
  ],
  pitches: [{ id: 'p1', brandId: 'b1', status: 'draft' }, { id: 'p2', brandId: 'b1', status: 'sent' }, { id: 'p3', brandId: 'b2', status: 'idea' }],
  contacts: [{ id: 'c1', name: 'Sam', email: 'sam@a.example', doNotContact: false }],
});

test('with a brand picked, Margot sees its bio, angles, open finds and pitch counts', () => {
  const ctx = chatContext(data(), { brandId: 'b1', today: '2026-12-21' });
  assert.match(ctx, /Bianca East \(personal, live\)/);
  assert.match(ctx, /Field notes from a lifelong amateur/);
  assert.match(ctx, /Learning in public: Show the half-built parts\./);
  assert.match(ctx, /Podcast wants guests.*Show A.*2026-12-30.*https:\/\/a\.example\/1/);
  assert.doesNotMatch(ctx, /Old one/);
  assert.match(ctx, /1 draft/);
  assert.match(ctx, /1 sent/);
  assert.doesNotMatch(ctx, /My Hyperfix/, 'other brands stay out when one is picked');
});

test('with All brands, she gets every brand with its status, and never contact emails', () => {
  const ctx = chatContext(data(), { today: '2026-12-21' });
  assert.match(ctx, /Bianca East \(personal, live\)/);
  assert.match(ctx, /My Hyperfix \(project, launching soon\)/);
  assert.doesNotMatch(ctx, /sam@a\.example/);
});

test('the context is capped so a big desk cannot flood the message', () => {
  const d = data();
  for (let i = 0; i < 400; i += 1) d.angles.push({ id: `x${i}`, brandId: 'b1', title: `Angle ${i}`, hook: 'h'.repeat(80) });
  assert.ok(chatContext(d, { brandId: 'b1', today: '2026-12-21' }).length <= 12000);
});

// Same timestamp on both, as happens when a reply is saved in the same millisecond.
const chat = [
  { id: 'm1', from: 'you', text: 'Draft me a pitch', at: '2026-12-21T19:00:05.000Z' },
  { id: 'm2', from: 'margot', text: 'Hi Sam, I write about learning in public...', at: '2026-12-21T19:00:05.000Z' },
];

test('a pitch made from Margot\'s reply is labelled hers and keeps her words', () => {
  const d = data();
  const { pitch } = pitchFromChat(d, chat, { messageId: 'm2', contactId: 'c1', brandId: 'b1', subject: 'Guest idea' }, { now: () => new Date('2026-12-21T19:05:00Z'), newId: () => 'p9' });
  assert.equal(pitch.draftedBy, 'margot');
  assert.equal(pitch.body, 'Hi Sam, I write about learning in public...');
  assert.equal(pitch.status, 'draft');
  assert.equal(pitch.approvedFingerprint, null, 'it still needs your approval');
  assert.match(pitch.margotNote, /chat/i);
});

test('only Margot\'s own replies can become her drafts', () => {
  assert.throws(() => pitchFromChat(data(), chat, { messageId: 'm1', contactId: 'c1', brandId: 'b1', subject: 's' }), (e) => e.status === 400);
  assert.throws(() => pitchFromChat(data(), chat, { messageId: 'nope', contactId: 'c1', brandId: 'b1', subject: 's' }), (e) => e.status === 404);
});

test('Margot sees your research terms in chat, marked unpublished, without the drafts as your words', () => {
  const terms = [
    { id: 'term:Cascade Synthesis', name: 'Cascade Synthesis', kind: 'concept', about: 'Insights chain across domains. Each one unlocks another.', drafted: ['about'] },
    { id: 'term:Infinite-tabs paralysis', name: 'Infinite-tabs paralysis', kind: 'concept', about: 'The freeze from too many open projects.', drafted: [] },
  ];
  const ctx = chatContext(data(), { brandId: 'b1', today: '2026-12-21', terms });
  assert.match(ctx, /Your research terms \(unpublished/);
  assert.match(ctx, /- Cascade Synthesis \(concept\): Insights chain across domains\./);
  assert.doesNotMatch(ctx, /Each one unlocks another/, 'only the first sentence');
  assert.match(ctx, /Infinite-tabs paralysis/);
  assert.doesNotMatch(chatContext(data(), { brandId: 'b1', today: '2026-12-21' }), /research terms/);
});

test('with a brand picked, Margot also sees its strategy page', () => {
  const d = data();
  d.strategies = { b1: { positioning: 'The brave amateur.', coreMessage: 'One lane is optional.', audiences: [{ name: 'Generalists', wants: 'permission' }], say: ['field notes'], avoid: ['hustle'], objectives: [{ text: '3 podcasts', by: '2027-06-30' }] } };
  const ctx = chatContext(d, { brandId: 'b1', today: '2026-12-21' });
  assert.match(ctx, /Positioning: The brave amateur\./);
  assert.match(ctx, /Core message: One lane is optional\./);
  assert.match(ctx, /Audiences: Generalists \(permission\)/);
  assert.match(ctx, /Objectives: 3 podcasts \(by 2027-06-30\)/);
  assert.match(ctx, /Words to use: field notes · Words to avoid: hustle/);
});
