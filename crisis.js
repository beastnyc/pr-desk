import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { fingerprint } from './pitches.js';

// The Crisis room: a calm checklist for when something goes wrong in public.
// Nothing here posts or sends anything. Statements need your yes on the exact words.
export const STEPS = [
  { key: 'pause', label: 'Pause' },
  { key: 'facts', label: 'Get the facts' },
  { key: 'holding', label: 'Holding statement' },
  { key: 'tell', label: 'Tell people first' },
  { key: 'respond', label: 'Respond and log' },
  { key: 'review', label: 'Close and review' },
];
const STEP_KEYS = STEPS.map((s) => s.key);
export const LOG_KINDS = ['note', 'press-question', 'statement', 'told', 'response'];

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const lists = (data) => { data.crises ??= []; data.statements ??= []; data.tellFirst ??= []; };
const brandOrNull = (data, v) => (text(v) ? requireBrand(data, text(v)).id : null);

function findIn(list, id, what) {
  const x = list.find((i) => i.id === id);
  if (!x) throw new InputError(404, `No ${what} with that id`);
  return x;
}

export const openCrisisOf = (data) => (data.crises ?? []).find((c) => c.status === 'open') ?? null;

export function openCrisis(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  lists(data);
  const title = text(body.title);
  if (!title) throw new InputError(400, 'Give it a short name, like "Comment taken out of context"');
  if (openCrisisOf(data)) throw new InputError(409, 'A crisis is already open; close it first');
  const at = now().toISOString();
  const crisis = {
    id: newId(), title, brandId: brandOrNull(data, body.brandId), status: 'open',
    steps: Object.fromEntries(STEP_KEYS.map((k) => [k, false])), facts: '', review: '',
    log: [{ at, kind: 'opened', text: title }], openedAt: at, closedAt: null, updatedAt: at,
  };
  data.crises.push(crisis);
  return crisis;
}

export function updateCrisis(data, id, body = {}, { now = () => new Date() } = {}) {
  lists(data);
  const c = findIn(data.crises, id, 'crisis');
  if (Object.hasOwn(body, 'facts')) c.facts = text(body.facts);
  if (body.steps) {
    for (const [k, v] of Object.entries(body.steps)) {
      if (!STEP_KEYS.includes(k)) throw new InputError(400, `Unknown step ${k}`);
      c.steps[k] = v === true;
    }
  }
  c.updatedAt = now().toISOString();
  return c;
}

// The log only grows: entries are added in time order and never edited.
export function logEntry(data, id, body = {}, { now = () => new Date() } = {}) {
  lists(data);
  const c = findIn(data.crises, id, 'crisis');
  if (c.status !== 'open') throw new InputError(409, 'This crisis is closed');
  const kind = text(body.kind);
  if (!LOG_KINDS.includes(kind)) throw new InputError(400, `Kind must be one of: ${LOG_KINDS.join(', ')}`);
  const entry = text(body.text);
  if (!entry) throw new InputError(400, 'Write what happened');
  const at = now().toISOString();
  c.log.push({ at, kind, text: entry });
  if (kind === 'response' || kind === 'press-question') c.steps.respond = true;
  if (kind === 'told') c.steps.tell = true;
  c.updatedAt = at;
  return c;
}

export function closeCrisis(data, id, body = {}, { now = () => new Date() } = {}) {
  lists(data);
  const c = findIn(data.crises, id, 'crisis');
  if (c.status !== 'open') throw new InputError(409, 'This crisis is already closed');
  const at = now().toISOString();
  c.review = text(body.review);
  c.steps.review = true;
  c.log.push({ at, kind: 'closed', text: c.review || 'Closed' });
  c.status = 'closed';
  c.closedAt = at;
  c.updatedAt = at;
  return c;
}

export function addStatement(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  lists(data);
  const title = text(body.title);
  const words = text(body.text);
  if (!title || !words) throw new InputError(400, 'A statement needs a title and its words');
  const at = now().toISOString();
  const s = {
    id: newId(), brandId: brandOrNull(data, body.brandId), title, text: words, status: 'draft', draftedBy: 'bianca',
    approvedFingerprint: null, approvedAt: null, createdAt: at, updatedAt: at,
  };
  data.statements.push(s);
  return s;
}

export function addMargotStatement(data, body = {}, opts = {}) {
  const s = addStatement(data, { title: body.title, text: body.text, brandId: body.brandId }, opts);
  s.draftedBy = 'margot';
  return s;
}

export function editStatement(data, id, body = {}, { now = () => new Date() } = {}) {
  lists(data);
  const s = findIn(data.statements, id, 'statement');
  if (Object.hasOwn(body, 'title')) s.title = text(body.title) || s.title;
  if (Object.hasOwn(body, 'text')) {
    const words = text(body.text);
    if (!words) throw new InputError(400, 'A statement needs its words');
    s.text = words;
  }
  if (Object.hasOwn(body, 'brandId')) s.brandId = brandOrNull(data, body.brandId);
  if (s.approvedFingerprint !== fingerprint(s.title, s.text)) Object.assign(s, { status: 'draft', approvedFingerprint: null, approvedAt: null });
  s.updatedAt = now().toISOString();
  return s;
}

export function approveStatement(data, id, { now = () => new Date() } = {}) {
  lists(data);
  const s = findIn(data.statements, id, 'statement');
  const at = now().toISOString();
  Object.assign(s, { status: 'approved', approvedFingerprint: fingerprint(s.title, s.text), approvedAt: at, updatedAt: at });
  return s;
}

// Copying a statement out for use: only the exact words you approved.
export function useStatement(data, id, body = {}, opts = {}) {
  lists(data);
  const s = findIn(data.statements, id, 'statement');
  if (s.status !== 'approved' || s.approvedFingerprint !== fingerprint(s.title, s.text)) {
    throw new InputError(409, 'Approve these exact words before using them');
  }
  const c = logEntry(data, text(body.crisisId), { kind: 'statement', text: s.text }, opts);
  c.steps.holding = true;
  return c;
}

export function addTellFirst(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  lists(data);
  const name = text(body.name);
  if (!name) throw new InputError(400, 'Who should hear it from you first?');
  const p = { id: newId(), name, how: text(body.how), note: text(body.note), createdAt: now().toISOString() };
  data.tellFirst.push(p);
  return p;
}

export function removeTellFirst(data, id) {
  lists(data);
  const p = findIn(data.tellFirst, id, 'person');
  data.tellFirst = data.tellFirst.filter((x) => x.id !== id);
  return p;
}

export function crisisView(data) {
  lists(data);
  return {
    steps: STEPS,
    open: openCrisisOf(data),
    closed: data.crises.filter((c) => c.status === 'closed').toSorted((a, b) => b.openedAt.localeCompare(a.openedAt)),
    statements: data.statements.toSorted((a, b) => a.title.localeCompare(b.title)),
    tellFirst: data.tellFirst,
  };
}
