import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insightsOf } from '../insights.js';

const world = () => ({
  brands: [{ id: 'b1', name: 'Bianca East' }, { id: 'b2', name: 'My Hyperfix' }],
  pitches: [
    { id: 'p1', brandId: 'b1', status: 'sent' },
    { id: 'p2', brandId: 'b1', status: 'replied' },
    { id: 'p3', brandId: 'b1', status: 'booked' },
    { id: 'p4', brandId: 'b2', status: 'declined' },
    { id: 'p5', brandId: 'b1', status: 'no-reply' },
    { id: 'p6', brandId: 'b1', status: 'draft' },
  ],
  coverage: [
    { id: 'v1', brandId: 'b1', type: 'podcast' }, { id: 'v2', brandId: 'b1', type: 'podcast' }, { id: 'v3', brandId: 'b2', type: 'article' },
  ],
  mentions: [
    { id: 'm1', brandId: 'b1', on: '2026-12-01', sentiment: 'positive' },
    { id: 'm2', brandId: 'b1', on: '2026-11-01', sentiment: 'negative' },
    { id: 'm3', brandId: 'b2', on: '2026-08-01', sentiment: 'neutral' },
    { id: 'm4', brandId: 'b1', on: '2025-01-01', sentiment: 'positive' },
  ],
  strategies: {
    b1: { objectives: [{ text: 'Two podcast guest spots', by: '2027-03-31' }, { text: 'Old goal', by: '2026-12-01' }, { text: 'No date', by: null }] },
  },
  events: [{ id: 'e1', brandId: 'b1', date: '2026-12-01', status: 'planned' }, { id: 'e2', brandId: 'b1', date: '2027-01-08', status: 'planned' }],
});

test('the pitch funnel counts pitches that went out, replies and bookings, with rates', () => {
  const i = insightsOf(world(), { today: '2026-12-21' });
  assert.deepEqual(i.funnel, { pitched: 5, replied: 3, booked: 1, replyRate: 60, bookRate: 20 });
});

test('coverage is counted by brand and by type, biggest first', () => {
  const i = insightsOf(world(), { today: '2026-12-21' });
  assert.deepEqual(i.coverageByBrand, [{ label: 'Bianca East', count: 2 }, { label: 'My Hyperfix', count: 1 }]);
  assert.deepEqual(i.coverageByType, [{ label: 'podcast', count: 2 }, { label: 'article', count: 1 }]);
});

test('mentions sentiment shows the last four quarters, oldest first', () => {
  const i = insightsOf(world(), { today: '2026-12-21' });
  assert.deepEqual(i.mentionsByQuarter, [
    { quarter: '2026-Q1', positive: 0, neutral: 0, negative: 0 },
    { quarter: '2026-Q2', positive: 0, neutral: 0, negative: 0 },
    { quarter: '2026-Q3', positive: 0, neutral: 1, negative: 0 },
    { quarter: '2026-Q4', positive: 1, neutral: 0, negative: 1 },
  ]);
});

test('objectives show how long is left, or that the date has passed', () => {
  const i = insightsOf(world(), { today: '2026-12-21' });
  assert.deepEqual(i.objectives, [
    { brand: 'Bianca East', text: 'Old goal', by: '2026-12-01', daysLeft: -20, state: 'past its date' },
    { brand: 'Bianca East', text: 'Two podcast guest spots', by: '2027-03-31', daysLeft: 100, state: '100 days left' },
    { brand: 'Bianca East', text: 'No date', by: null, daysLeft: null, state: 'no date set' },
  ]);
});

test('a brand narrows every number; an empty desk says what to log', () => {
  const i = insightsOf(world(), { today: '2026-12-21', brandId: 'b2' });
  assert.deepEqual(i.funnel, { pitched: 1, replied: 1, booked: 0, replyRate: 100, bookRate: 0 });
  assert.deepEqual(i.coverageByBrand, [{ label: 'My Hyperfix', count: 1 }]);
  assert.deepEqual(i.objectives, []);
  const empty = insightsOf({ brands: [], pitches: [], coverage: [] }, { today: '2026-12-21' });
  assert.deepEqual(empty.funnel, { pitched: 0, replied: 0, booked: 0, replyRate: null, bookRate: null });
  assert.equal(empty.events.done, 0);
  assert.ok(empty.empty.length >= 3);
  assert.ok(empty.empty.every((line) => typeof line === 'string' && line.length > 10));
});

test('events done and upcoming are counted', () => {
  assert.deepEqual(insightsOf(world(), { today: '2026-12-21' }).events, { done: 1, upcoming: 1 });
});
