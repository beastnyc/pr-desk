import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { pitchWarnings } from './contacts.js';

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
const EDITABLE = new Set(['idea', 'draft', 'ready']);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

function find(data, id) {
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
  const project = text(body.project);
  if (!project) throw new InputError(400, 'A pitch needs a project');
  const angleId = text(body.angleId) || null;
  if (angleId && !data.angles.some((a) => a.id === angleId)) throw new InputError(400, 'No angle with that id');
  const subject = text(body.subject);
  const pitchBody = text(body.body);
  const at = now().toISOString();
  const status = subject && pitchBody ? 'draft' : 'idea';
  const warnings = pitchWarnings(data, contact.id, now());
  const pitch = {
    id: newId(), contactId: contact.id, project, angleId, subject, body: pitchBody, status,
    draftedBy: 'bianca', approvedFingerprint: null, sentAt: null, followUpOn: null,
    history: [{ status, at }], createdAt: at, updatedAt: at,
  };
  data.pitches.push(pitch);
  return { pitch, warnings };
}

export function editPitch(data, id, body = {}, { now = () => new Date() } = {}) {
  const pitch = find(data, id);
  if (!EDITABLE.has(pitch.status)) throw new InputError(409, 'A pitch that has gone out can no longer be edited');
  const has = (k) => Object.hasOwn(body, k);
  if (has('project')) {
    if (!text(body.project)) throw new InputError(400, 'A pitch needs a project');
    pitch.project = text(body.project);
  }
  if (has('angleId')) {
    const angleId = text(body.angleId) || null;
    if (angleId && !data.angles.some((a) => a.id === angleId)) throw new InputError(400, 'No angle with that id');
    pitch.angleId = angleId;
  }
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
  const pitch = find(data, id);
  const to = body.status;
  if (!STATUSES.includes(to)) throw new InputError(400, `Status must be one of: ${STATUSES.join(', ')}`);
  if (to === 'ready') throw new InputError(409, 'Only your approval of the exact text makes a pitch ready');
  if (!MOVES[pitch.status].includes(to)) throw new InputError(409, `A ${pitch.status} pitch can't move to ${to}`);
  if (to === 'draft' && !(pitch.subject && pitch.body)) throw new InputError(409, 'Write a subject and body first');
  if (to === 'sent' && pitch.status === 'ready') {
    if (!isDay(body.sentOn)) throw new InputError(400, 'Give the date you sent it (YYYY-MM-DD)');
    pitch.sentAt = new Date(`${body.sentOn}T12:00:00Z`).toISOString();
  }
  if (to === 'draft') pitch.approvedFingerprint = null;
  move(pitch, to, now().toISOString());
  return pitch;
}

export function undoStatus(data, id, { now = () => new Date() } = {}) {
  const pitch = find(data, id);
  if (pitch.history.length < 2) throw new InputError(409, 'Nothing to undo');
  const undone = pitch.history.pop();
  if (undone.status === 'sent' && pitch.history.at(-1).status === 'ready') pitch.sentAt = null;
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

export function boardOf(data, { project } = {}) {
  const contacts = new Map(data.contacts.map((c) => [c.id, c]));
  const angles = new Map(data.angles.map((a) => [a.id, a]));
  const columns = Object.fromEntries(STATUSES.map((s) => [s, []]));
  for (const p of data.pitches) {
    if (project && p.project !== project) continue;
    const c = contacts.get(p.contactId);
    columns[p.status].push({
      ...p,
      contact: c ? { id: c.id, name: c.name, outlet: c.outlet, email: c.email } : null,
      angle: p.angleId ? angles.get(p.angleId)?.title ?? null : null,
      mailto: mailtoFor(data, p),
    });
  }
  for (const list of Object.values(columns)) list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const projects = [...new Set([...data.pitches, ...data.angles].map((x) => x.project))].sort();
  return { columns, projects };
}
