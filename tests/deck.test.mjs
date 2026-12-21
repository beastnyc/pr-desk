import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deckOf } from '../deck.js';

function world() {
  return {
    brands: [
      { id: 'b1', name: 'Bianca East', kind: 'personal', status: 'live', oneLine: 'Field notes from a lifelong amateur', url: 'https://biancaeast.com', bio: 'Writer and maker.', pressEmail: '' },
      { id: 'b2', name: 'My Hyperfix', kind: 'project', status: 'launching soon', oneLine: 'Write your own site', url: 'https://myhyperfix.org', bio: '', pressEmail: 'hi@myhyperfix.org' },
    ],
    angles: [
      { id: 'a1', brandId: 'b1', title: 'The lifelong amateur', hook: 'Learning in public', story: 'Long story', proofPoints: ['p1'] },
      { id: 'a2', brandId: 'b1', title: 'One lane', hook: 'AuDHD', story: '', proofPoints: [] },
      { id: 'a3', brandId: 'b1', title: 'Take back the web', hook: 'Hand-made sites', story: '', proofPoints: [] },
      { id: 'a4', brandId: 'b1', title: 'Fourth', hook: 'x', story: '', proofPoints: [] },
      { id: 'a9', brandId: 'b2', title: 'Other brand', hook: 'x', story: '', proofPoints: [] },
    ],
    coverage: [
      { id: 'v1', brandId: 'b1', outlet: 'Old Mag', title: 'Old', url: '', date: '2026-01-01', type: 'article', createdAt: 'a' },
      { id: 'v2', brandId: 'b1', outlet: 'New Pod', title: 'New', url: 'https://x.example', date: '2026-12-01', type: 'podcast', createdAt: 'b' },
      { id: 'v3', brandId: 'b2', outlet: 'Elsewhere', title: 'No', url: '', date: '2026-12-02', type: 'quote', createdAt: 'c' },
    ],
    pitches: [], contacts: [],
  };
}

test('a deck is only made for a live brand', () => {
  assert.throws(() => deckOf(world(), 'b2'), { status: 409 });
  assert.throws(() => deckOf(world(), 'nope'), { status: 404 });
});

test('the deck has a cover, about, up to three angles, As seen in, and contact', () => {
  const d = deckOf(world(), 'b1');
  assert.deepEqual(d.slides.map((s) => s.kind), ['cover', 'about', 'angles', 'seen', 'contact']);
  assert.equal(d.slides[0].title, 'Bianca East');
  assert.equal(d.slides[2].angles.length, 3);
  assert.deepEqual(d.slides[3].items.map((c) => c.outlet), ['New Pod', 'Old Mag']);
});

test('you can choose which angles go in, in your order, still at most three, only this brand\'s', () => {
  const d = deckOf(world(), 'b1', { angleIds: ['a3', 'a9', 'a1'] });
  assert.deepEqual(d.slides[2].angles.map((a) => a.id), ['a3', 'a1']);
});

test('empty parts are left out rather than shown blank', () => {
  const data = world();
  data.coverage = [];
  data.brands[0].bio = '';
  const kinds = deckOf(data, 'b1').slides.map((s) => s.kind);
  assert.deepEqual(kinds, ['cover', 'angles', 'contact']);
});

test('contact uses the brand\'s press email, else its website', () => {
  const data = world();
  assert.deepEqual(deckOf(data, 'b1').slides.at(-1), { kind: 'contact', email: '', url: 'https://biancaeast.com' });
  data.brands[0].pressEmail = 'press@biancaeast.com';
  assert.equal(deckOf(data, 'b1').slides.at(-1).email, 'press@biancaeast.com');
});

test('stories go in the deck only when picked, only this brand\'s, at most three, after the angles', () => {
  const data = world();
  data.stories = [
    { id: 's1', brandId: 'b1', title: 'Tea cookies', story: 'We made tea cookies.', inDeck: true, createdAt: '1' },
    { id: 's2', brandId: 'b1', title: 'Not picked', story: 'x', inDeck: false, createdAt: '2' },
    { id: 's3', brandId: 'b2', title: 'Other brand', story: 'x', inDeck: true, createdAt: '3' },
  ];
  const d = deckOf(data, 'b1');
  assert.deepEqual(d.slides.map((s) => s.kind), ['cover', 'about', 'angles', 'stories', 'seen', 'contact']);
  assert.deepEqual(d.slides[3].stories, [{ title: 'Tea cookies', story: 'We made tea cookies.' }]);
  data.stories[0].inDeck = false;
  assert.ok(!deckOf(data, 'b1').slides.some((s) => s.kind === 'stories'));
});
