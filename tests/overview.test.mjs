import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overviewOf, COMPONENTS } from '../overview.js';

const data = () => ({
  brands: [{ id: 'b1', name: 'Bianca East', kind: 'personal', status: 'live' }, { id: 'b2', name: 'My Hyperfix', kind: 'project', status: 'in progress' }],
  angles: [{ id: 'a1', brandId: 'b1', title: 'x' }, { id: 'a2', brandId: 'b1', title: 'y' }, { id: 'a3', brandId: 'b2', title: 'z' }],
  contacts: [{ id: 'c1', role: 'journalist' }, { id: 'c2', role: 'editor' }],
  pitches: [
    { id: 'p1', brandId: 'b1', status: 'sent', followUpOn: '2026-12-20' },
    { id: 'p2', brandId: 'b1', status: 'booked' },
    { id: 'p3', brandId: 'b2', status: 'draft' },
  ],
  coverage: [{ id: 'v1', brandId: 'b1', type: 'podcast' }],
  opportunities: [{ id: 'o1', status: 'new', brandId: 'b1', createdAt: '2026-12-21' }, { id: 'o2', status: 'dismissed', brandId: 'b1', createdAt: '2026-12-21' }],
  crises: [], statements: [{ id: 's1', approvedFingerprint: 'abc' }, { id: 's2', approvedFingerprint: null }],
});

test('there are 15 components, numbered in order, each pointing at a screen or marked coming', () => {
  assert.equal(COMPONENTS.length, 15);
  assert.deepEqual(COMPONENTS.map((c) => c.n), Array.from({ length: 15 }, (_, i) => i + 1));
  const o = overviewOf(data(), { today: '2026-12-21', termsCount: 99 });
  assert.equal(o.length, 15);
  for (const c of o) {
    assert.ok(c.name && c.summary, c.name);
    assert.ok(['live', 'coming'].includes(c.state), c.name);
    if (c.state === 'live') assert.ok(c.view, `${c.name} needs a screen`);
  }
});

test('live parts show real counts from the desk', () => {
  const by = Object.fromEntries(overviewOf(data(), { today: '2026-12-21', termsCount: 99 }).map((c) => [c.key, c]));
  assert.equal(by.media.summary, '2 contacts · 1 pitch out · 1 follow-up due');
  assert.equal(by.publicity.summary, '1 open find from Margot · 1 booked');
  assert.equal(by.positioning.summary, '2 brands · 3 angles · positioning 0 of 2');
  assert.equal(by.crisis.summary, 'No crisis open · 1 approved statement ready');
  assert.equal(by.thought.summary, '99 research terms · Nothing yet');
  assert.equal(by.measure.summary, '1 piece of coverage · 1 of 2 pitches out got a yes');
});

test('a picked brand narrows the counts', () => {
  const by = Object.fromEntries(overviewOf(data(), { today: '2026-12-21', brandId: 'b2', termsCount: 0 }).map((c) => [c.key, c]));
  assert.equal(by.media.summary, '2 contacts · 0 pitches out · 0 follow-ups due');
  assert.equal(by.positioning.summary, '1 brand · 1 angle · positioning not set');
});

test('an open crisis shows on the crisis card', () => {
  const d = data();
  d.crises.push({ id: 'k', status: 'open', title: 'Bad review' });
  const crisis = overviewOf(d, { today: '2026-12-21' }).find((c) => c.key === 'crisis');
  assert.equal(crisis.summary, 'Open now: Bad review');
  assert.equal(crisis.alert, true);
});

test('strategy is live: it shows what is written, or says it is not written yet', async () => {
  const d = data();
  let by = Object.fromEntries(overviewOf(d, { today: '2026-12-21', brandId: 'b1' }).map((c) => [c.key, c]));
  assert.equal(by.strategy.state, 'live');
  assert.equal(by.strategy.view, 'strategy');
  assert.equal(by.strategy.summary, 'Not written yet');
  d.strategies = { b1: { objectives: [{ text: 'x' }, { text: 'y' }], audiences: [{ name: 'a' }], coreMessage: 'm', positioning: 'p', differentiators: ['d'] } };
  by = Object.fromEntries(overviewOf(d, { today: '2026-12-21', brandId: 'b1' }).map((c) => [c.key, c]));
  assert.equal(by.strategy.summary, '2 objectives · 1 audience · core message set');
  assert.equal(by.positioning.summary, '1 brand · 2 angles · positioning set');
  by = Object.fromEntries(overviewOf(d, { today: '2026-12-21' }).map((c) => [c.key, c]));
  assert.equal(by.strategy.summary, '1 of 2 brands has a strategy');
});

test('work items bring thought leadership, digital, creators, community, public affairs and internal to life', () => {
  const d = data();
  d.work = [
    { id: 'w1', type: 'op-ed', part: 'thought', status: 'in progress', brandId: 'b1' },
    { id: 'w2', type: 'keynote', part: 'thought', status: 'idea', brandId: 'b1' },
    { id: 'w3', type: 'advocacy', part: 'public', status: 'done', brandId: null },
  ];
  const by = Object.fromEntries(overviewOf(d, { today: '2026-12-21', termsCount: 99 }).map((c) => [c.key, c]));
  assert.equal(by.thought.summary, '99 research terms · 2 pieces of work, 1 in progress');
  assert.equal(by.public.state, 'live');
  assert.equal(by.public.view, 'work');
  assert.equal(by.public.summary, '0 policymakers or institutions · 1 piece of work, 0 in progress');
  assert.equal(by.internal.summary, '0 team members · Nothing yet');
  assert.equal(by.digital.summary, 'Nothing yet · posts live in Publishing Desk');
});

test('people and partners count toward their parts, and media counts only press contacts', () => {
  const d = data();
  d.contacts.push({ id: 'c3', role: 'creator' }, { id: 'c4', role: 'creator' }, { id: 'c5', role: 'community partner' }, { id: 'c6', role: 'policymaker or institution' }, { id: 'c7', role: 'team' });
  const by = Object.fromEntries(overviewOf(d, { today: '2026-12-21' }).map((c) => [c.key, c]));
  assert.equal(by.media.summary, '2 contacts · 1 pitch out · 1 follow-up due');
  assert.equal(by.creators.summary, '2 creators · Nothing yet');
  assert.equal(by.community.summary, '1 community partner · Nothing yet');
  assert.equal(by.public.summary, '1 policymaker or institution · Nothing yet');
  assert.equal(by.internal.summary, '1 team member · Nothing yet');
});

test('reputation is live once mentions exist: this quarter by sentiment, and whether the check is due', () => {
  const d = data();
  let rep = overviewOf(d, { today: '2026-12-21' }).find((c) => c.key === 'reputation');
  assert.equal(rep.state, 'live');
  assert.equal(rep.view, 'mentions');
  assert.equal(rep.summary, 'No mentions logged this quarter · quarterly check due');
  d.mentions = [
    { id: 'm1', brandId: 'b1', on: '2026-12-01', sentiment: 'positive', status: 'seen' },
    { id: 'm2', brandId: 'b1', on: '2026-11-01', sentiment: 'negative', status: 'new' },
    { id: 'm3', brandId: 'b2', on: '2026-06-01', sentiment: 'negative', status: 'seen' },
  ];
  d.reputationChecks = [{ quarter: '2026-Q4', at: '2026-12-20T10:00:00Z', notes: '', counts: {} }];
  rep = overviewOf(d, { today: '2026-12-21' }).find((c) => c.key === 'reputation');
  assert.equal(rep.summary, '2 mentions this quarter · 1 negative · 1 new from Margot · checked this quarter');
  assert.equal(rep.alert, false);
});

test('content and storytelling is live: stories banked and how many are in the deck', () => {
  const d = data();
  let c = overviewOf(d, { today: '2026-12-21' }).find((x) => x.key === 'content');
  assert.equal(c.state, 'live');
  assert.equal(c.view, 'stories');
  assert.equal(c.summary, 'No stories banked yet');
  d.stories = [{ id: 's1', brandId: 'b1', inDeck: true }, { id: 's2', brandId: 'b1', inDeck: false }, { id: 's3', brandId: 'b2', inDeck: false }];
  c = overviewOf(d, { today: '2026-12-21' }).find((x) => x.key === 'content');
  assert.equal(c.summary, '3 stories · 1 in the deck');
  c = overviewOf(d, { today: '2026-12-21', brandId: 'b2' }).find((x) => x.key === 'content');
  assert.equal(c.summary, '1 story · 0 in the deck');
});

test('events are live: upcoming count, the next one, and follow-ups due', () => {
  const d = data();
  let ev = overviewOf(d, { today: '2026-12-21' }).find((x) => x.key === 'events');
  assert.equal(ev.state, 'live');
  assert.equal(ev.view, 'events');
  assert.equal(ev.summary, 'No events yet');
  d.events = [
    { id: 'e1', brandId: 'b1', title: 'Autscape', date: '2027-08-10', status: 'planned', followUpOn: '2027-08-12' },
    { id: 'e2', brandId: 'b1', title: 'CUNY panel', date: '2027-01-08', status: 'planned', followUpOn: '2027-01-12' },
    { id: 'e3', brandId: 'b1', title: 'Meetup', date: '2026-12-10', status: 'planned', followUpOn: '2026-12-14', followedUpAt: null },
  ];
  ev = overviewOf(d, { today: '2026-12-21' }).find((x) => x.key === 'events');
  assert.equal(ev.summary, '2 upcoming · next: CUNY panel, Jan 8 · 1 follow-up due');
});

test('measurement opens Insights, and nothing is "coming" any more', () => {
  const o = overviewOf(data(), { today: '2026-12-21' });
  assert.equal(o.find((c) => c.key === 'measure').view, 'insights');
  assert.deepEqual(o.filter((c) => c.state !== 'live').map((c) => c.key), []);
});
