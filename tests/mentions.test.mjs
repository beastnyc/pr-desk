import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SENTIMENTS, MAX_MARGOT_PER_DAY, addMention, editMention, listMentions, quarterOf, reputationOf, saveReputationCheck, saveWatch, mentionQueries,
} from '../mentions.js';
import { InputError } from '../errors.js';

const NOW = new Date('2026-12-21T15:00:00Z');
let n = 0;
const opts = { now: () => NOW, newId: () => `m${++n}` };
const fresh = () => ({ brands: [{ id: 'b1', name: 'Bianca East', status: 'live' }, { id: 'b2', name: 'My Hyperfix', status: 'in progress' }], contacts: [], pitches: [], crises: [] });
const one = (extra = {}) => ({ url: 'https://example.com/post', title: 'Mentioned in a roundup', sentiment: 'positive', brandId: 'b1', ...extra });

test('logs a mention with an https link, a sentiment and the day it ran', () => {
  const data = fresh();
  assert.deepEqual(SENTIMENTS, ['positive', 'neutral', 'negative']);
  const m = addMention(data, one({ outlet: ' The Cut ', on: '2026-12-19', note: 'Quoted my post' }), opts);
  assert.equal(m.url, 'https://example.com/post');
  assert.equal(m.outlet, 'The Cut');
  assert.equal(m.on, '2026-12-19');
  assert.equal(m.sentiment, 'positive');
  assert.equal(m.filedBy, 'bianca');
  assert.equal(m.status, 'seen');
  assert.deepEqual(data.mentions, [m]);
});

test('the day defaults to today; links must be https; sentiment and title are required', () => {
  assert.equal(addMention(fresh(), one(), opts).on, '2026-12-21');
  for (const url of ['http://example.com', 'javascript:alert(1)', '']) {
    assert.throws(() => addMention(fresh(), one({ url }), opts), (e) => e instanceof InputError && e.status === 400 && /https/.test(e.message));
  }
  assert.throws(() => addMention(fresh(), one({ sentiment: 'angry' }), opts), /Sentiment/);
  assert.throws(() => addMention(fresh(), one({ title: ' ' }), opts), /title/i);
  assert.throws(() => addMention(fresh(), one({ brandId: 'nope' }), opts), (e) => e.status === 400 || e.status === 404);
});

test('the same link is logged once', () => {
  const data = fresh();
  addMention(data, one(), opts);
  assert.throws(() => addMention(data, one({ url: 'https://example.com/post' }), opts), (e) => e.status === 409);
});

test('a negative mention never opens a crisis by itself', () => {
  const data = fresh();
  addMention(data, one({ sentiment: 'negative' }), opts);
  assert.deepEqual(data.crises, []);
});

test("Margot's mentions arrive as new, labelled hers, at most a few a day", () => {
  const data = fresh();
  const m = addMention(data, one(), { ...opts, by: 'margot' });
  assert.equal(m.filedBy, 'margot');
  assert.equal(m.status, 'new');
  for (let i = 2; i <= MAX_MARGOT_PER_DAY; i += 1) addMention(data, one({ url: `https://example.com/${i}` }), { ...opts, by: 'margot' });
  assert.throws(() => addMention(data, one({ url: 'https://example.com/over' }), { ...opts, by: 'margot' }), (e) => e.status === 429);
  assert.ok(addMention(data, one({ url: 'https://example.com/mine' }), opts));
});

test('you can edit sentiment, note and mark seen; links stay https', () => {
  const data = fresh();
  const m = addMention(data, one(), { ...opts, by: 'margot' });
  const e = editMention(data, m.id, { sentiment: 'negative', note: 'Misquoted', status: 'seen' }, opts);
  assert.equal(e.sentiment, 'negative');
  assert.equal(e.note, 'Misquoted');
  assert.equal(e.status, 'seen');
  assert.throws(() => editMention(data, m.id, { url: 'http://x.com' }, opts), /https/);
  assert.throws(() => editMention(data, 'missing', {}, opts), (x) => x.status === 404);
});

test('mentions list newest first, new ones on top, and narrow to a brand', () => {
  const data = fresh();
  addMention(data, one({ url: 'https://a.com/1', on: '2026-12-01' }), opts);
  addMention(data, one({ url: 'https://a.com/2', on: '2026-12-10', brandId: 'b2' }), opts);
  addMention(data, one({ url: 'https://a.com/3', on: '2026-11-01' }), { ...opts, by: 'margot' });
  assert.deepEqual(listMentions(data).map((m) => m.url), ['https://a.com/3', 'https://a.com/2', 'https://a.com/1']);
  assert.deepEqual(listMentions(data, { brandId: 'b1' }).map((m) => m.url), ['https://a.com/3', 'https://a.com/1']);
});

test('the quarterly reputation check counts this quarter and says when it is due', () => {
  assert.equal(quarterOf('2026-12-21'), '2026-Q4');
  assert.equal(quarterOf('2027-01-02'), '2027-Q1');
  const data = fresh();
  addMention(data, one({ url: 'https://a.com/1', on: '2026-10-05' }), opts);
  addMention(data, one({ url: 'https://a.com/2', on: '2026-12-01', sentiment: 'negative' }), opts);
  addMention(data, one({ url: 'https://a.com/3', on: '2026-09-30', sentiment: 'neutral' }), opts);
  let r = reputationOf(data, { today: '2026-12-21' });
  assert.equal(r.quarter, '2026-Q4');
  assert.deepEqual(r.counts, { positive: 1, neutral: 0, negative: 1 });
  assert.equal(r.checkDue, true);
  assert.equal(r.lastCheck, null);
  saveReputationCheck(data, { notes: 'One misquote, corrected.' }, { now: () => NOW });
  r = reputationOf(data, { today: '2026-12-21' });
  assert.equal(r.checkDue, false);
  assert.equal(r.lastCheck.quarter, '2026-Q4');
  assert.equal(r.lastCheck.notes, 'One misquote, corrected.');
  assert.deepEqual(r.lastCheck.counts, { positive: 1, neutral: 0, negative: 1 });
  assert.equal(reputationOf(data, { today: '2027-01-02' }).checkDue, true);
});

test('Margot searches only the names you approve, at most 10', () => {
  const data = fresh();
  assert.deepEqual(mentionQueries(data), []);
  saveWatch(data, { names: ['Bianca East', ' biancaeast.com ', '', 'Bianca East'] });
  assert.deepEqual(data.mentionWatch.names, ['Bianca East', 'biancaeast.com']);
  const q = mentionQueries(data);
  assert.deepEqual(q.map((x) => x.name), ['Bianca East', 'biancaeast.com']);
  assert.match(q[0].query, /"Bianca East"/);
  assert.throws(() => saveWatch(data, { names: Array.from({ length: 11 }, (_, i) => `n${i}`) }), /10/);
});
