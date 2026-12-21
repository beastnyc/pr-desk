import { quarterOf } from './mentions.js';
import { stateOf } from './events.js';

// Research, measurement and evaluation: the numbers behind your PR, from what you've logged.
const PITCHED = new Set(['sent', 'replied', 'booked', 'declined', 'no-reply']);
const ANSWERED = new Set(['replied', 'booked', 'declined']);
const DAY_MS = 24 * 60 * 60 * 1000;
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : null);

function tally(list, labelOf) {
  const counts = new Map();
  for (const x of list) { const k = labelOf(x); counts.set(k, (counts.get(k) ?? 0) + 1); }
  return [...counts].map(([label, count]) => ({ label, count })).toSorted((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

// The last four quarters, oldest first, ending with today's.
function lastQuarters(today, n = 4) {
  let year = Number(today.slice(0, 4));
  let q = Number(quarterOf(today).slice(-1));
  const out = [];
  for (let i = 0; i < n; i += 1) {
    out.unshift(`${year}-Q${q}`);
    q -= 1;
    if (q === 0) { q = 4; year -= 1; }
  }
  return out;
}

export function insightsOf(data, { today, brandId } = {}) {
  const mine = (list) => (list ?? []).filter((x) => !brandId || x.brandId === brandId);
  const brandName = new Map((data.brands ?? []).map((b) => [b.id, b.name]));

  const pitched = mine(data.pitches).filter((p) => PITCHED.has(p.status));
  const replied = pitched.filter((p) => ANSWERED.has(p.status)).length;
  const booked = pitched.filter((p) => p.status === 'booked').length;
  const funnel = { pitched: pitched.length, replied, booked, replyRate: pct(replied, pitched.length), bookRate: pct(booked, pitched.length) };

  const coverage = mine(data.coverage);
  const coverageByBrand = tally(coverage, (c) => brandName.get(c.brandId) ?? 'No brand');
  const coverageByType = tally(coverage, (c) => c.type);

  const mentions = mine(data.mentions);
  const mentionsByQuarter = lastQuarters(today).map((quarter) => {
    const these = mentions.filter((m) => quarterOf(m.on) === quarter);
    return { quarter, ...Object.fromEntries(['positive', 'neutral', 'negative'].map((s) => [s, these.filter((m) => m.sentiment === s).length])) };
  });

  const objectives = Object.entries(data.strategies ?? {})
    .filter(([id]) => !brandId || id === brandId)
    .flatMap(([id, s]) => (s.objectives ?? []).map((o) => {
      const daysLeft = o.by ? Math.round((Date.parse(`${o.by}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS) : null;
      const state = daysLeft === null ? 'no date set' : daysLeft < 0 ? 'past its date' : daysLeft === 0 ? 'due today' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
      return { brand: brandName.get(id) ?? 'Unknown brand', text: o.text, by: o.by ?? null, daysLeft, state };
    }))
    .toSorted((a, b) => (a.by === null) - (b.by === null) || (a.by ?? '').localeCompare(b.by ?? ''));

  const events = mine(data.events).map((e) => stateOf(e, today));
  const eventCounts = { done: events.filter((s) => s === 'done').length, upcoming: events.filter((s) => s === 'upcoming').length };

  // Plain lines on what to log, for the parts with nothing to show yet.
  const empty = [
    funnel.pitched ? null : 'No pitches have gone out yet. Once you mark a pitch Sent, the funnel fills in.',
    coverage.length ? null : 'No coverage logged yet. When a booked pitch runs, log it under Coverage.',
    mentions.length ? null : 'No mentions logged yet. Add them under Mentions, or list names for Margot to look for.',
    objectives.length ? null : 'No objectives yet. Add them on Strategy and positioning, with a target date.',
    events.length ? null : 'No events yet. Add talks, panels and meetups under Events.',
  ].filter(Boolean);

  return { funnel, coverageByBrand, coverageByType, mentionsByQuarter, objectives, events: eventCounts, empty };
}
