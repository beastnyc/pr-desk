import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { isDay } from './dates.js';

// Reputation: where you were mentioned, how it read, and a check once a quarter.
// A negative mention offers the Crisis room; nothing here opens one by itself.
export const SENTIMENTS = ['positive', 'neutral', 'negative'];
export const MAX_MARGOT_PER_DAY = 5;
const MAX_NAMES = 10;
const STATUSES = ['new', 'seen'];

const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };
const lists = (data) => { data.mentions ??= []; data.reputationChecks ??= []; };

export const quarterOf = (day) => `${day.slice(0, 4)}-Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const url = has('url') ? text(body.url, 2000) : current.url;
  if (!isHttps(url)) throw new InputError(400, 'A mention needs its https link');
  const title = has('title') ? text(body.title, 200) : current.title;
  if (!title) throw new InputError(400, 'A mention needs a title: what it is, in a few words');
  const sentiment = has('sentiment') ? text(body.sentiment) : current.sentiment;
  if (!SENTIMENTS.includes(sentiment)) throw new InputError(400, `Sentiment must be one of: ${SENTIMENTS.join(', ')}`);
  const brandId = has('brandId') ? (text(body.brandId) ? requireBrand(data, text(body.brandId)).id : null) : current.brandId ?? null;
  const on = has('on') ? text(body.on) : current.on;
  if (on && !isDay(on)) throw new InputError(400, 'The day must be YYYY-MM-DD');
  const status = has('status') ? text(body.status) : current.status;
  if (status && !STATUSES.includes(status)) throw new InputError(400, `Status must be one of: ${STATUSES.join(', ')}`);
  return {
    url, title, sentiment, brandId, on, status,
    outlet: has('outlet') ? text(body.outlet, 160) : current.outlet ?? '',
    note: has('note') ? text(body.note, 2000) : current.note ?? '',
  };
}

export function addMention(data, body = {}, { now = () => new Date(), newId = randomUUID, by = 'bianca' } = {}) {
  lists(data);
  const at = now().toISOString();
  const today = at.slice(0, 10);
  const fields = clean(data, body);
  if (data.mentions.some((m) => m.url === fields.url)) throw new InputError(409, 'That mention is already logged');
  if (by === 'margot' && data.mentions.filter((m) => m.filedBy === 'margot' && m.createdAt.slice(0, 10) === today).length >= MAX_MARGOT_PER_DAY) {
    throw new InputError(429, `Margot files at most ${MAX_MARGOT_PER_DAY} mentions a day`);
  }
  const mention = {
    id: newId(), ...fields, on: fields.on || today,
    // Margot's finds wait for you to look; the ones you log are already seen.
    status: by === 'margot' ? 'new' : 'seen', filedBy: by === 'margot' ? 'margot' : 'bianca',
    createdAt: at, updatedAt: at,
  };
  data.mentions.push(mention);
  return mention;
}

export function editMention(data, id, body = {}, { now = () => new Date() } = {}) {
  lists(data);
  const m = data.mentions.find((x) => x.id === id);
  if (!m) throw new InputError(404, 'No mention with that id');
  const fields = clean(data, body, m);
  if (data.mentions.some((x) => x.id !== id && x.url === fields.url)) throw new InputError(409, 'That mention is already logged');
  return Object.assign(m, fields, { updatedAt: now().toISOString() });
}

export function listMentions(data, { brandId } = {}) {
  return (data.mentions ?? [])
    .filter((m) => !brandId || m.brandId === brandId)
    .toSorted((a, b) => (b.status === 'new') - (a.status === 'new') || b.on.localeCompare(a.on) || b.createdAt.localeCompare(a.createdAt));
}

const countBy = (list) => Object.fromEntries(SENTIMENTS.map((s) => [s, list.filter((m) => m.sentiment === s).length]));

export function reputationOf(data, { today, brandId } = {}) {
  const quarter = quarterOf(today);
  const these = listMentions(data, { brandId }).filter((m) => quarterOf(m.on) === quarter);
  const checks = data.reputationChecks ?? [];
  const lastCheck = checks.length ? checks.at(-1) : null;
  return {
    quarter,
    counts: countBy(these),
    newFromMargot: these.filter((m) => m.status === 'new').length,
    checkDue: !checks.some((c) => c.quarter === quarter),
    lastCheck,
  };
}

// Once a quarter you read the mentions and write a line on how things stand.
export function saveReputationCheck(data, body = {}, { now = () => new Date() } = {}) {
  lists(data);
  const at = now().toISOString();
  const quarter = quarterOf(at.slice(0, 10));
  const check = { quarter, at, notes: text(body.notes, 4000), counts: reputationOf(data, { today: at.slice(0, 10) }).counts };
  data.reputationChecks = data.reputationChecks.filter((c) => c.quarter !== quarter);
  data.reputationChecks.push(check);
  return check;
}

// The names Margot may search for. Only you set them; with none, she searches nothing.
export function saveWatch(data, body = {}) {
  const raw = Array.isArray(body.names) ? body.names : [];
  const names = [...new Set(raw.map((n) => text(n, 80)).filter(Boolean))];
  if (names.length > MAX_NAMES) throw new InputError(400, `Keep it to ${MAX_NAMES} names or fewer`);
  data.mentionWatch = { names };
  return data.mentionWatch;
}

export const watchOf = (data) => ({ names: data.mentionWatch?.names ?? [] });

export function mentionQueries(data) {
  return watchOf(data).names.map((name) => ({ name, query: `"${name}"` }));
}
