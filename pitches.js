import { createHash, randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { pitchWarnings } from './contacts.js';
import { requireBrand } from './brands.js';
import { addWorkingDays, isDay } from './dates.js';
import { seasonIdFrom } from './seasons.js';

// Default wait before a follow-up is due.
export const FOLLOW_UP_WORKING_DAYS = 5;

export const STATUSES = ['idea', 'draft', 'ready', 'sent', 'replied', 'booked', 'declined', 'no-reply'];
// Where you can move a pitch by hand. "ready" is missing on purpose: only your
// approval of the exact text (slice 4) makes a pitch ready to send.
const MOVES = {
  idea: ['draft'],
  draft: ['idea'],
  ready: ['draft', 'sent'],
  sent: ['replied', 'no-reply'],
  replied: ['booked', 'declined', 'sent'],
  booked: [],
  declined: [],
  'no-reply': ['replied'],
};
// The exact words you approved. Any change to subject or body no longer matches.
export const fingerprint = (subject, body) => createHash('sha256').update(`${subject}\n\n${body}`, 'utf8').digest('hex');
const matchesApproval = (p) => Boolean(p.approvedFingerprint) && p.approvedFingerprint === fingerprint(p.subject, p.body);

const EDITABLE = new Set(['idea', 'draft', 'ready']);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

export function findPitch(data, id) {
  const pitch = data.pitches.find((p) => p.id === id);
  if (!pitch) throw new InputError(404, 'No pitch with that id');
  return pitch;
}

function move(pitch, status, at) {
  pitch.status = status;
  pitch.history.push({ status, at });
  pitch.updatedAt = at;
}

export function addPitch(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  const contact = data.contacts.find((c) => c.id === body.contactId);
  if (!contact) throw new InputError(400, 'Pick a contact for this pitch');
  const brandId = requireBrand(data, text(body.brandId)).id;
  const angleId = text(body.angleId) || null;
  if (angleId && !data.angles.some((a) => a.id === angleId)) throw new InputError(400, 'No angle with that id');
  const seasonId = seasonIdFrom(data, body);
  const subject = text(body.subject);
  const pitchBody = text(body.body);
  const at = now().toISOString();
  const status = subject && pitchBody ? 'draft' : 'idea';
  const warnings = pitchWarnings(data, contact.id, now());
  const pitch = {
    id: newId(), contactId: contact.id, brandId, angleId, seasonId, subject, body: pitchBody, status,
    draftedBy: 'bianca', approvedFingerprint: null, sentAt: null, followUpOn: null,
    history: [{ status, at }], createdAt: at, updatedAt: at,
  };
  data.pitches.push(pitch);
  return { pitch, warnings };
}

export function editPitch(data, id, body = {}, { now = () => new Date() } = {}) {
  const pitch = findPitch(data, id);
  if (!EDITABLE.has(pitch.status)) throw new InputError(409, 'A pitch that has gone out can no longer be edited');
  const has = (k) => Object.hasOwn(body, k);
  if (has('brandId')) pitch.brandId = requireBrand(data, text(body.brandId)).id;
  if (has('angleId')) {
    const angleId = text(body.angleId) || null;
    if (angleId && !data.angles.some((a) => a.id === angleId)) throw new InputError(400, 'No angle with that id');
    pitch.angleId = angleId;
  }
  if (has('seasonId')) pitch.seasonId = seasonIdFrom(data, body);
  if (has('subject')) pitch.subject = text(body.subject);
  if (has('body')) pitch.body = text(body.body);
  const at = now().toISOString();
  pitch.updatedAt = at;
  const complete = pitch.subject && pitch.body;
  if (pitch.status === 'ready' || (pitch.status === 'idea' && complete)) {
    pitch.approvedFingerprint = null;
    move(pitch, 'draft', at);
  }
  return pitch;
}

export function setStatus(data, id, body = {}, { now = () => new Date() } = {}) {
  const pitch = findPitch(data, id);
  const to = body.status;
  if (!STATUSES.includes(to)) throw new InputError(400, `Status must be one of: ${STATUSES.join(', ')}`);
  if (to === 'ready') throw new InputError(409, 'Only your approval of the exact text makes a pitch ready');
  if (!MOVES[pitch.status].includes(to)) throw new InputError(409, `A ${pitch.status} pitch can't move to ${to}`);
  if (to === 'draft' && !(pitch.subject && pitch.body)) throw new InputError(409, 'Write a subject and body first');
  if (to === 'sent' && pitch.status === 'ready') {
    if (!matchesApproval(pitch)) throw new InputError(409, 'The text changed since you approved it; approve it again first');
    if (!isDay(body.sentOn)) throw new InputError(400, 'Give the date you sent it (YYYY-MM-DD)');
    pitch.sentAt = new Date(`${body.sentOn}T12:00:00Z`).toISOString();
    pitch.followUpOn = addWorkingDays(body.sentOn, FOLLOW_UP_WORKING_DAYS);
    pitch.followUps = 0;
  }
  if (to === 'sent' && pitch.status === 'replied') {
    pitch.followUpOn = addWorkingDays(now().toISOString().slice(0, 10), FOLLOW_UP_WORKING_DAYS);
    pitch.followUps = 0;
  }
  if (to === 'draft') pitch.approvedFingerprint = null;
  move(pitch, to, now().toISOString());
  return pitch;
}

export function undoStatus(data, id, { now = () => new Date() } = {}) {
  const pitch = findPitch(data, id);
  if (pitch.history.length < 2) throw new InputError(409, 'Nothing to undo');
  const undone = pitch.history.pop();
  if (undone.followUp) {
    pitch.followUps = 0;
    pitch.followedUpOn = null;
    pitch.followUpOn = undone.prevFollowUpOn ?? null;
  } else if (undone.status === 'sent' && pitch.history.at(-1).status === 'ready') {
    pitch.sentAt = null;
    pitch.followUpOn = null;
    pitch.followUps = 0;
  }
  pitch.status = pitch.history.at(-1).status;
  pitch.updatedAt = now().toISOString();
  return pitch;
}

export function mailtoFor(data, pitch) {
  const contact = data.contacts.find((c) => c.id === pitch.contactId);
  if (!contact?.email) return null;
  const q = `subject=${encodeURIComponent(pitch.subject)}&body=${encodeURIComponent(pitch.body)}`;
  return `mailto:${contact.email}?${q}`;
}

export function decoratePitch(data, p) {
  const c = data.contacts.find((x) => x.id === p.contactId);
  const brand = data.brands.find((b) => b.id === p.brandId);
  return {
    ...p,
    contact: c ? { id: c.id, name: c.name, outlet: c.outlet, email: c.email, links: c.links ?? [] } : null,
    brand: brand ? { id: brand.id, name: brand.name } : null,
    angle: p.angleId ? data.angles.find((a) => a.id === p.angleId)?.title ?? null : null,
    mailto: mailtoFor(data, p),
  };
}

export function boardOf(data, { brandId } = {}) {
  const columns = Object.fromEntries(STATUSES.map((s) => [s, []]));
  for (const p of data.pitches) {
    if (brandId && p.brandId !== brandId) continue;
    columns[p.status].push(decoratePitch(data, p));
  }
  for (const list of Object.values(columns)) list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { columns };
}

export function approvePitch(data, id, { now = () => new Date() } = {}) {
  const pitch = findPitch(data, id);
  if (pitch.status !== 'draft') throw new InputError(409, `Only a draft can be approved (this one is ${pitch.status})`);
  if (!(pitch.subject && pitch.body)) throw new InputError(409, 'Write a subject and body first');
  const at = now().toISOString();
  pitch.approvedFingerprint = fingerprint(pitch.subject, pitch.body);
  pitch.approvedAt = at;
  move(pitch, 'ready', at);
  return pitch;
}

// Margot files drafts for you to read. She can't set a status, an approval or a
// sent date, and never writes to someone marked do not contact.
export function addMargotDraft(data, body = {}, opts = {}) {
  const contact = data.contacts.find((c) => c.id === body.contactId);
  if (contact?.doNotContact) throw new InputError(409, `${contact.name} is marked do not contact`);
  if (!(text(body.subject) && text(body.body))) throw new InputError(400, 'A Margot draft needs a subject and body');
  const { contactId, brandId, angleId, subject } = body;
  const result = addPitch(data, { contactId, brandId, angleId, subject, body: body.body }, opts);
  result.pitch.draftedBy = 'margot';
  result.pitch.margotNote = text(body.note);
  return result;
}
