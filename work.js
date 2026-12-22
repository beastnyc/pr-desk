import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { isDay } from './dates.js';
import { seasonIdFrom } from './seasons.js';

// One list for everything you make or do for PR that isn't a pitch.
// The type decides which of the 15 parts it belongs to.
export const PARTS = {
  media: 'Media relations',
  thought: 'Thought leadership',
  digital: 'Digital and social PR',
  creators: 'Influencer and creator relations',
  community: 'Community relations',
  public: 'Public affairs',
  internal: 'Internal communications',
};
export const WORK_TYPES = {
  'press release': 'media',
  'interview prep': 'media',
  'op-ed': 'thought',
  keynote: 'thought',
  'expert comment': 'thought',
  campaign: 'digital',
  collaboration: 'creators',
  'community initiative': 'community',
  advocacy: 'public',
  'team update': 'internal',
};
export const WORK_STATUSES = ['idea', 'planning', 'in progress', 'pitched', 'done', 'dropped'];
const CLOSED = new Set(['done', 'dropped']);
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const type = has('type') ? text(body.type) : current.type;
  if (!Object.hasOwn(WORK_TYPES, type)) throw new InputError(400, `Type must be one of: ${Object.keys(WORK_TYPES).join(', ')}`);
  const title = has('title') ? text(body.title, 200) : current.title;
  if (!title) throw new InputError(400, 'A work item needs a title');
  const brandId = has('brandId') ? text(body.brandId) || null : current.brandId ?? null;
  if (brandId && !data.brands.some((b) => b.id === brandId)) throw new InputError(400, 'No brand with that id');
  const status = has('status') ? text(body.status) : current.status ?? 'idea';
  if (!WORK_STATUSES.includes(status)) throw new InputError(400, `Status must be one of: ${WORK_STATUSES.join(', ')}`);
  const due = has('due') ? text(body.due) || null : current.due ?? null;
  if (due && !isDay(due)) throw new InputError(400, 'Due must be YYYY-MM-DD');
  const contactIds = has('contactIds') ? (Array.isArray(body.contactIds) ? body.contactIds.map((c) => text(c)).filter(Boolean) : []) : current.contactIds ?? [];
  for (const id of contactIds) if (!data.contacts.some((c) => c.id === id)) throw new InputError(400, 'No contact with that id');
  const terms = has('terms') ? (Array.isArray(body.terms) ? body.terms.map((t) => text(t, 120)).filter(Boolean).slice(0, 3) : []) : current.terms ?? [];
  const notes = has('notes') ? text(body.notes, 4000) : current.notes ?? '';
  return { type, part: WORK_TYPES[type], title, brandId, status, due, contactIds, terms, notes, seasonId: seasonIdFrom(data, body, current) };
}

export function addWork(data, body = {}, { now = () => new Date(), newId = randomUUID, by = 'bianca' } = {}) {
  data.work ??= [];
  const fields = clean(data, body);
  // Margot only suggests: whatever she sends starts as an idea, labelled hers.
  if (by === 'margot') fields.status = 'idea';
  const at = now().toISOString();
  const item = { id: newId(), ...fields, draftedBy: by === 'margot' ? 'margot' : 'bianca', createdAt: at, updatedAt: at };
  data.work.push(item);
  return item;
}

export function editWork(data, id, body = {}, { now = () => new Date() } = {}) {
  const item = (data.work ?? []).find((w) => w.id === id);
  if (!item) throw new InputError(404, 'No work item with that id');
  return Object.assign(item, clean(data, body, item), { updatedAt: now().toISOString() });
}

export function listWork(data, { part, brandId } = {}) {
  return (data.work ?? [])
    .filter((w) => (!part || w.part === part) && (!brandId || w.brandId === brandId))
    .toSorted((a, b) => (CLOSED.has(a.status) - CLOSED.has(b.status))
      || (a.due ?? '9999').localeCompare(b.due ?? '9999')
      || a.createdAt.localeCompare(b.createdAt));
}
