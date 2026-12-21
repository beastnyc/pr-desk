import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webQueries, KINDS } from '../scout/web.mjs';
import { screenFinds } from '../scout/scout.mjs';

const ctx = {
  brands: [
    { id: 'b1', name: 'Bianca East', live: true, oneLine: 'Field notes from a lifelong amateur', angles: [{ id: 'a1', title: 'The lifelong amateur', hook: 'Learning in public at any age' }] },
    { id: 'b2', name: 'My Hyperfix', live: false, angles: [{ id: 'a2', title: 'Hyperfixations', hook: 'x' }] },
  ],
};

test('web searches cover each kind of opening for live brands only, a few at a time', () => {
  const qs = webQueries(ctx, { year: 2027 });
  assert.ok(qs.length > 0 && qs.length <= 12);
  assert.ok(qs.every((q) => q.brandId === 'b1'));
  assert.deepEqual([...new Set(qs.map((q) => q.kind))].sort(), [...KINDS].sort());
  assert.ok(qs.some((q) => /podcast/i.test(q.query) && /learning in public|lifelong amateur/i.test(q.query)));
  assert.ok(qs.some((q) => /2027/.test(q.query)));
});

test('no live brands means no searches', () => {
  assert.deepEqual(webQueries({ brands: [ctx.brands[1]] }, { year: 2027 }), []);
});

test('finds that look paid are held back before posting, with the reason', () => {
  const finds = [
    { source: 'web', title: 'Guests wanted', request: 'We book guests weekly.' },
    { source: 'web', title: 'Get featured', request: 'Featured placement for a $149 fee' },
    { source: 'web', title: 'Sponsored roundup', request: '' },
  ];
  const { keep, held } = screenFinds(finds);
  assert.deepEqual(keep.map((f) => f.title), ['Guests wanted']);
  assert.deepEqual(held.map((h) => [h.title, h.result]), [['Get featured', 'skipped: looks paid'], ['Sponsored roundup', 'skipped: looks paid']]);
});

test('prices in a normal request, like a gift guide budget, are not mistaken for a fee', () => {
  const { keep } = screenFinds([{ source: 'email', title: 'Holiday gift guide', request: 'Looking for handmade gifts under $50 for our gift guide.' }]);
  assert.equal(keep.length, 1);
});

test('web queries search an angle by its short title, not a long hook in quotes', () => {
  const qs = webQueries({ brands: [
    { id: 'b1', name: 'Bianca East', live: true, oneLine: 'Field notes from a lifelong amateur', angles: [
      { id: 'a1', title: 'Learning in public', hook: 'Why learning in public, and showing the half-built parts, beats waiting until you are an expert' },
    ] },
  ] }, { year: 2027 });
  assert.ok(qs.length > 0);
  for (const q of qs) {
    assert.ok(!q.query.includes('half-built'), `long hook leaked into: ${q.query}`);
    assert.ok(q.query.includes('learning in public') || q.query.includes('Learning in public'), q.query);
    assert.ok(!q.query.includes('"Learning in public"'), `title should not be an exact phrase: ${q.query}`);
  }
});

test('a brand with no angles is searched by its name, not its one-line in quotes', () => {
  const qs = webQueries({ brands: [{ id: 'b1', name: 'My Hyperfix', live: true, oneLine: 'Claim an address, write HTML by hand in the browser, and your site is live', angles: [] }] }, { year: 2027 });
  for (const q of qs) assert.ok(q.query.includes('My Hyperfix') && !q.query.includes('Claim an address'), q.query);
});
