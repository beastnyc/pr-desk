import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strategyOf, saveStrategy } from '../strategy.js';

const now = () => new Date('2026-12-21T20:00:00Z');
const world = () => ({ brands: [{ id: 'b1', name: 'Bianca East', kind: 'personal', status: 'live' }], angles: [], pitches: [] });

test('a brand with no strategy yet gets an empty page, not an error', () => {
  const s = strategyOf(world(), 'b1');
  assert.deepEqual(s, { brandId: 'b1', positioning: '', differentiators: [], objectives: [], audiences: [], coreMessage: '', proofPoints: [], say: [], avoid: [], updatedAt: null });
  assert.throws(() => strategyOf(world(), 'nope'), { status: 404 });
});

test('saving keeps clean lists and only the fields given', () => {
  const data = world();
  saveStrategy(data, 'b1', {
    positioning: '  Field notes from a lifelong amateur. ',
    differentiators: ['Writes from an AuDHD perspective', ' ', 'Coins her own terms'],
    objectives: [{ text: '3 podcast appearances', by: '2027-06-30' }, { text: '' }, { text: 'One talk', by: 'soon' }],
    audiences: [{ name: 'Multipotentialites', wants: 'permission not to niche' }, { name: '' }],
    coreMessage: 'You do not have to pick one lane.',
    say: ['lifelong amateur'], avoid: ['hustle'],
  }, { now });
  const s = strategyOf(data, 'b1');
  assert.equal(s.positioning, 'Field notes from a lifelong amateur.');
  assert.deepEqual(s.differentiators, ['Writes from an AuDHD perspective', 'Coins her own terms']);
  assert.deepEqual(s.objectives, [{ text: '3 podcast appearances', by: '2027-06-30' }, { text: 'One talk', by: null }]);
  assert.deepEqual(s.audiences, [{ name: 'Multipotentialites', wants: 'permission not to niche' }]);
  assert.equal(s.updatedAt, '2026-12-21T20:00:00.000Z');
  saveStrategy(data, 'b1', { coreMessage: 'New core.' }, { now });
  assert.equal(strategyOf(data, 'b1').positioning, 'Field notes from a lifelong amateur.', 'untouched fields stay');
  assert.equal(strategyOf(data, 'b1').coreMessage, 'New core.');
});

test('lists are capped so the page stays one page', () => {
  const data = world();
  saveStrategy(data, 'b1', { differentiators: Array.from({ length: 30 }, (_, i) => `d${i}`), audiences: Array.from({ length: 30 }, (_, i) => ({ name: `a${i}` })) }, { now });
  assert.equal(strategyOf(data, 'b1').differentiators.length, 10);
  assert.equal(strategyOf(data, 'b1').audiences.length, 8);
});
