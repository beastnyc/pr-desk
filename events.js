import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { addWorkingDays, isDay } from './dates.js';
import { seasonIdFrom } from './seasons.js';

// Events and experiential PR: talks, panels, launches and meetups, each with a date,
// your role, a prep checklist and a follow-up date that shows up in Today.
export const EVENT_ROLES = ['speaker', 'panelist', 'host', 'attendee'];
export const CHECKLISTS = {
  speaker: ['Confirm the title, length and format', 'Send your bio and headshot', 'Write or update your slides', 'Tell your audience you are speaking', 'Plan who to follow up with'],
  panelist: ['Confirm the topic and the other panelists', 'Send your bio and headshot', 'Prepare three talking points', 'Tell your audience you are on the panel'],
  host: ['Book the place or the link', 'Invite people', 'Write the run of show', 'Send reminders the day before'],
  attendee: ['Pick who you want to meet', 'Have a link or card to share', 'Note who you met and what you promised'],
};
const STATUSES = ['planned', 'cancelled'];
const FOLLOW_UP_AFTER = 2; // working days

const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

function cleanChecklist(v) {
  return (Array.isArray(v) ? v : []).slice(0, 20)
    .map((c) => ({ text: text(c?.text, 200), done: c?.done === true })).filter((c) => c.text);
}

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const title = has('title') ? text(body.title, 200) : current.title;
  if (!title) throw new InputError(400, 'An event needs a title');
  const date = has('date') ? text(body.date) : current.date;
  if (!isDay(date)) throw new InputError(400, 'Give the event date as YYYY-MM-DD');
  const role = has('role') ? text(body.role) : current.role;
  if (!EVENT_ROLES.includes(role)) throw new InputError(400, `Role must be one of: ${EVENT_ROLES.join(', ')}`);
  const url = has('url') ? text(body.url, 2000) : current.url ?? '';
  if (url && !isHttps(url)) throw new InputError(400, 'The event link must start with https://');
  const brandId = has('brandId') ? (text(body.brandId) ? requireBrand(data, text(body.brandId)).id : null) : current.brandId ?? null;
  const followUpOn = has('followUpOn') && text(body.followUpOn) ? text(body.followUpOn) : (has('date') || !current.followUpOn ? addWorkingDays(date, FOLLOW_UP_AFTER) : current.followUpOn);
  if (!isDay(followUpOn)) throw new InputError(400, 'Give the follow-up date as YYYY-MM-DD');
  const status = has('status') ? text(body.status) : current.status ?? 'planned';
  if (!STATUSES.includes(status)) throw new InputError(400, `Status must be one of: ${STATUSES.join(', ')}`);
  return {
    title, date, role, url, brandId, followUpOn, status, seasonId: seasonIdFrom(data, body, current),
    place: has('place') ? text(body.place, 200) : current.place ?? '',
    notes: has('notes') ? text(body.notes, 4000) : current.notes ?? '',
    checklist: has('checklist') ? cleanChecklist(body.checklist) : current.checklist ?? CHECKLISTS[role].map((t) => ({ text: t, done: false })),
  };
}

export function addEvent(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  data.events ??= [];
  const at = now().toISOString();
  const event = { id: newId(), ...clean(data, body), followedUpAt: null, createdAt: at, updatedAt: at };
  data.events.push(event);
  return event;
}

function findEvent(data, id) {
  const e = (data.events ?? []).find((x) => x.id === id);
  if (!e) throw new InputError(404, 'No event with that id');
  return e;
}

export function editEvent(data, id, body = {}, { now = () => new Date() } = {}) {
  const e = findEvent(data, id);
  return Object.assign(e, clean(data, body, e), { updatedAt: now().toISOString() });
}

export function markEventFollowedUp(data, id, { now = () => new Date() } = {}) {
  const e = findEvent(data, id);
  if (e.followedUpAt) throw new InputError(409, 'You already followed up on this event');
  e.followedUpAt = now().toISOString();
  e.updatedAt = e.followedUpAt;
  return e;
}

// Past events count as done without you doing anything.
export const stateOf = (e, today) => (e.status === 'cancelled' ? 'cancelled' : e.date < today ? 'done' : 'upcoming');
const ORDER = { upcoming: 0, done: 1, cancelled: 2 };

export function listEvents(data, { today, brandId } = {}) {
  return (data.events ?? [])
    .filter((e) => !brandId || e.brandId === brandId)
    .map((e) => ({ ...e, state: stateOf(e, today) }))
    .toSorted((a, b) => ORDER[a.state] - ORDER[b.state]
      || (a.state === 'upcoming' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
}

export function eventFollowUpsDue(data, { today, brandId } = {}) {
  return listEvents(data, { today, brandId })
    .filter((e) => e.state === 'done' && !e.followedUpAt && e.followUpOn <= today)
    .toSorted((a, b) => a.followUpOn.localeCompare(b.followUpOn));
}
