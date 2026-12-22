import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { addDays, addMonths, isDay } from './dates.js';

// Seasons: the moments worth planning around (awareness months, holidays, conference and award
// seasons, gift guides, your own launches), with when to pitch each kind of outlet.
// PR Desk keeps the one list; Publishing Desk reads it from GET /api/seasons.
export const SEASON_KINDS = ['awareness', 'holiday', 'conference', 'awards', 'gift-guides', 'launch'];
export const LEAD_DEFAULTS = { printMonths: 5, podcastWeeks: 8, onlineWeeks: 3, postsWeeks: 2 };
const LEAD_LIMITS = { printMonths: [1, 12, 'Print'], podcastWeeks: [1, 26, 'Podcast'], onlineWeeks: [1, 12, 'Online'], postsWeeks: [1, 12, 'Posts'] };

const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

// A window's plan: the angle you'll take, ideas, and which steps are done.
export const DONE_STEPS = ['deadline', 'print', 'podcast', 'online', 'posts'];
const emptyPlan = () => ({ angle: '', ideas: [], done: Object.fromEntries(DONE_STEPS.map((k) => [k, false])) });
export const planOf = (w) => {
  const p = w.plan ?? {};
  return { angle: p.angle ?? '', ideas: p.ideas ?? [], done: Object.fromEntries(DONE_STEPS.map((k) => [k, p.done?.[k] === true])) };
};
export const isPlanned = (w) => { const p = planOf(w); return Boolean(p.angle || p.ideas.length); };

function cleanPlan(body, current) {
  const plan = planOf({ plan: current });
  if (!body || typeof body !== 'object') return plan;
  if (Object.hasOwn(body, 'angle')) plan.angle = text(body.angle, 600);
  if (Object.hasOwn(body, 'ideas')) plan.ideas = (Array.isArray(body.ideas) ? body.ideas : []).map((i) => text(i, 200)).filter(Boolean).slice(0, 10);
  if (body.done && typeof body.done === 'object') for (const k of DONE_STEPS) if (Object.hasOwn(body.done, k)) plan.done[k] = body.done[k] === true;
  return plan;
}

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const name = has('name') ? text(body.name, 160) : current.name;
  if (!name) throw new InputError(400, 'A window needs a name');
  const start = has('start') ? text(body.start) : current.start;
  if (!isDay(start)) throw new InputError(400, 'Give the start as YYYY-MM-DD');
  const end = has('end') ? text(body.end) || start : current.end ?? start;
  if (!isDay(end)) throw new InputError(400, 'Give the end as YYYY-MM-DD');
  if (end < start) throw new InputError(400, 'The end comes before the start');
  const kind = has('kind') ? text(body.kind) : current.kind;
  if (!SEASON_KINDS.includes(kind)) throw new InputError(400, `Kind must be one of: ${SEASON_KINDS.join(', ')}`);
  const brandIds = has('brandIds')
    ? [...new Set((Array.isArray(body.brandIds) ? body.brandIds : []).map((b) => requireBrand(data, text(b)).id))]
    : current.brandIds ?? [];
  const sourceUrl = has('sourceUrl') ? text(body.sourceUrl, 2000) : current.sourceUrl ?? '';
  if (sourceUrl && !isHttps(sourceUrl)) throw new InputError(400, 'The source link must start with https://');
  // A conference or award's own deadline (call for proposals, entries), when it has one.
  const deadline = has('deadline') ? text(body.deadline) || null : current.deadline ?? null;
  if (deadline && !isDay(deadline)) throw new InputError(400, 'Give the deadline as YYYY-MM-DD');
  const plan = has('plan') ? cleanPlan(body.plan, current.plan) : current.plan ?? emptyPlan();
  return { name, start, end, kind, brandIds, sourceUrl, deadline, notes: has('notes') ? text(body.notes, 4000) : current.notes ?? '', plan };
}

export const SEASON_STATUSES = ['accepted', 'suggested', 'dismissed'];
export const MAX_MARGOT_SEASONS_PER_DAY = 5;
const sameWindow = (a, b) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.start === b.start;

// Margot's windows arrive as suggestions, labelled hers, each with the link its date comes from.
// A window she filed before, even one Bianca dismissed, can't be filed again.
export function addSeason(data, body = {}, { now = () => new Date(), newId = randomUUID, by = 'bianca' } = {}) {
  data.seasons ??= [];
  const fields = clean(data, body);
  const at = now().toISOString();
  if (by === 'margot') {
    if (!fields.sourceUrl) throw new InputError(400, 'Margot needs a source link for every date she suggests');
    if (data.seasons.some((s) => sameWindow(s, fields))) throw new InputError(409, 'That window is already in Seasons, or was dismissed');
    const today = at.slice(0, 10);
    if (data.seasons.filter((s) => s.suggestedBy === 'margot' && s.createdAt.slice(0, 10) === today).length >= MAX_MARGOT_SEASONS_PER_DAY) {
      throw new InputError(429, `Margot suggests at most ${MAX_MARGOT_SEASONS_PER_DAY} windows a day`);
    }
  }
  const season = { id: newId(), ...fields, status: by === 'margot' ? 'suggested' : 'accepted', suggestedBy: by === 'margot' ? 'margot' : null, createdAt: at, updatedAt: at };
  data.seasons.push(season);
  return season;
}

function findSeason(data, id) {
  const w = (data.seasons ?? []).find((s) => s.id === id);
  if (!w) throw new InputError(404, 'No window with that id');
  return w;
}

export function editSeason(data, id, body = {}, { now = () => new Date() } = {}) {
  const w = findSeason(data, id);
  return Object.assign(w, clean(data, body, w), { updatedAt: now().toISOString() });
}

// Things you can tag to a window: a pitch, a work item, an event or a story.
const TAGGED = ['pitches', 'work', 'events', 'stories'];

// The window a pitch, work item, event or story is for, if any. It has to be one that exists.
export function seasonIdFrom(data, body, current = {}) {
  if (!Object.hasOwn(body, 'seasonId')) return current.seasonId ?? null;
  const id = text(body.seasonId);
  if (!id) return null;
  if (!(data.seasons ?? []).some((s) => s.id === id)) throw new InputError(400, 'No window with that id');
  return id;
}

export function removeSeason(data, id) {
  const w = findSeason(data, id);
  data.seasons = data.seasons.filter((s) => s !== w);
  // The things tagged to it stay; they just aren't tied to a window any more.
  for (const key of TAGGED) for (const item of data[key] ?? []) if (item.seasonId === id) item.seasonId = null;
  return { removed: id };
}

export const leadTimesOf = (data) => ({ ...LEAD_DEFAULTS, ...(data.leadTimes ?? {}) });

export function saveLeadTimes(data, body = {}) {
  const next = leadTimesOf(data);
  for (const [k, [min, max, label]] of Object.entries(LEAD_LIMITS)) {
    if (!Object.hasOwn(body, k)) continue;
    const v = Number(body[k]);
    if (!Number.isInteger(v) || v < min || v > max) throw new InputError(400, `${label} lead time must be a whole number from ${min} to ${max}`);
    next[k] = v;
  }
  data.leadTimes = next;
  return next;
}

// When to pitch each kind of outlet, and when your own posts should be drafted.
export function datesFor(start, lead) {
  return {
    pitchBy: { print: addMonths(start, -lead.printMonths), podcast: addDays(start, -7 * lead.podcastWeeks), online: addDays(start, -7 * lead.onlineWeeks) },
    prepBy: addDays(start, -7 * lead.postsWeeks),
  };
}

export function listSeasons(data, { from, to, brandId, status = 'accepted' } = {}) {
  const lead = leadTimesOf(data);
  return (data.seasons ?? [])
    .filter((w) => (!status || w.status === status) && (!from || w.end >= from) && (!to || w.start <= to)
      && (!brandId || w.brandIds.includes(brandId)))
    .toSorted((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name))
    .map((w) => ({ ...w, plan: planOf(w), ...datesFor(w.start, lead), tagged: Object.fromEntries(TAGGED.map((k) => [k, (data[k] ?? []).filter((x) => x.seasonId === w.id).length])) }));
}

// Get ahead: every pitch-by, posts-by and deadline from today through `days` days from now, soonest first.
// A window with no brands ticked shows whichever brand you're looking at.
export const GET_AHEAD_DAYS = 14;
const AHEAD_ORDER = ['deadline', 'print', 'podcast', 'online', 'posts'];

export function getAheadOf(data, { today, brandId, days = GET_AHEAD_DAYS } = {}) {
  const last = addDays(today, days);
  const items = [];
  for (const w of listSeasons(data, { from: today })) {
    if (brandId && w.brandIds.length && !w.brandIds.includes(brandId)) continue;
    const dates = { deadline: w.deadline, ...w.pitchBy, posts: w.prepBy };
    for (const what of AHEAD_ORDER) {
      const by = dates[what];
      if (by && by >= today && by <= last && !w.plan.done[what]) items.push({ seasonId: w.id, name: w.name, kind: w.kind, start: w.start, end: w.end, brandIds: w.brandIds, what, by });
    }
  }
  return items.sort((a, b) => a.by.localeCompare(b.by) || AHEAD_ORDER.indexOf(a.what) - AHEAD_ORDER.indexOf(b.what) || a.name.localeCompare(b.name));
}

// Bianca's call on one of Margot's suggestions.
function decide(data, id, status, now) {
  const w = findSeason(data, id);
  if (w.status !== 'suggested') throw new InputError(409, 'Only a suggested window can be accepted or dismissed');
  w.status = status;
  w.updatedAt = now().toISOString();
  return w;
}
export const acceptSeason = (data, id, { now = () => new Date() } = {}) => decide(data, id, 'accepted', now);
export const dismissSeason = (data, id, { now = () => new Date() } = {}) => decide(data, id, 'dismissed', now);

// Margot's ideas for a window Bianca accepted: up to 3, kept apart from Bianca's own plan.
export function setMargotIdeas(data, id, ideas, { now = () => new Date() } = {}) {
  const w = findSeason(data, id);
  if (w.status !== 'accepted') throw new InputError(409, 'Margot adds ideas only to windows Bianca accepted');
  w.margotIdeas = (Array.isArray(ideas) ? ideas : []).map((i) => text(i, 200)).filter(Boolean).slice(0, 3);
  w.updatedAt = now().toISOString();
  return w;
}

// Margot's monthly look-ahead: due once each calendar month. She gets every window already known
// (so she doesn't file one twice) and the accepted ones still waiting for her ideas.
export function lookAheadOf(data, { today }) {
  const known = (data.seasons ?? []).toSorted((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  return {
    due: (data.lookedAheadOn ?? '').slice(0, 7) !== today.slice(0, 7),
    today,
    until: addMonths(today, 12),
    known: known.map(({ id, name, start, end, kind, status }) => ({ id, name, start, end, kind, status })),
    needIdeas: known.filter((w) => w.status === 'accepted' && w.end >= today && !(w.margotIdeas ?? []).length)
      .map((w) => ({ id: w.id, name: w.name, start: w.start, end: w.end, kind: w.kind, brandIds: w.brandIds, notes: w.notes, angle: planOf(w).angle })),
  };
}

export function markLookedAhead(data, today) {
  data.lookedAheadOn = today;
  return { lookedAheadOn: today };
}
