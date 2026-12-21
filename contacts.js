import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';

// People and partners, grouped by the part of PR they belong to. Press comes first
// because every older contact is press and keeps its role.
export const CONTACT_GROUPS = {
  press: ['journalist', 'podcast host', 'editor', 'newsletter', 'event'],
  creators: ['creator'],
  community: ['community partner'],
  public: ['policymaker or institution'],
  internal: ['team'],
};
export const ROLES = Object.values(CONTACT_GROUPS).flat();
export const contactGroup = (role) => Object.keys(CONTACT_GROUPS).find((g) => CONTACT_GROUPS[g].includes(role)) ?? 'press';
const RECENT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const list = (v) => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);
const sameOutlet = (a, b) => text(a).toLowerCase() !== '' && text(a).toLowerCase() === text(b).toLowerCase();

function clean(body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const c = {
    name: has('name') ? text(body.name) : current.name,
    outlet: has('outlet') ? text(body.outlet) : current.outlet ?? '',
    role: has('role') ? text(body.role) : current.role,
    email: has('email') ? text(body.email) : current.email ?? '',
    links: has('links') ? list(body.links) : current.links ?? [],
    beats: has('beats') ? list(body.beats) : current.beats ?? [],
    notes: has('notes') ? text(body.notes) : current.notes ?? '',
    doNotContact: has('doNotContact') ? body.doNotContact === true : current.doNotContact ?? false,
  };
  if (!c.name) throw new InputError(400, 'A contact needs a name');
  if (!ROLES.includes(c.role)) throw new InputError(400, `Role must be one of: ${ROLES.join(', ')}`);
  if (c.email && !EMAIL.test(c.email)) throw new InputError(400, 'That email is not an address');
  return c;
}

function checkEmailFree(data, email, exceptId) {
  if (!email) return;
  const taken = data.contacts.find((c) => c.id !== exceptId && c.email.toLowerCase() === email.toLowerCase());
  if (taken) throw new InputError(409, `${taken.name} already has that email`);
}

export function addContact(data, body, { now = () => new Date(), newId = randomUUID } = {}) {
  const fields = clean(body ?? {});
  checkEmailFree(data, fields.email);
  const at = now().toISOString();
  const contact = { id: newId(), ...fields, createdAt: at, updatedAt: at };
  data.contacts.push(contact);
  return contact;
}

export function editContact(data, id, body, { now = () => new Date() } = {}) {
  const contact = data.contacts.find((c) => c.id === id);
  if (!contact) throw new InputError(404, 'No contact with that id');
  const fields = clean(body ?? {}, contact);
  checkEmailFree(data, fields.email, id);
  Object.assign(contact, fields, { updatedAt: now().toISOString() });
  return contact;
}

// Things to know before pitching this person: they asked not to be contacted, or they
// (or someone at the same outlet) already got a pitch from you in the last 30 days.
export function pitchWarnings(data, contactId, now = new Date()) {
  const contact = data.contacts.find((c) => c.id === contactId);
  if (!contact) throw new InputError(404, 'No contact with that id');
  const warnings = [];
  if (contact.doNotContact) {
    warnings.push({ code: 'do-not-contact', message: `${contact.name} is marked do not contact` });
  }
  const since = now.getTime() - RECENT_DAYS * DAY_MS;
  const recent = data.pitches.filter((p) => p.sentAt && Date.parse(p.sentAt) >= since);
  const byId = new Map(data.contacts.map((c) => [c.id, c]));
  const at = (c) => (c.outlet ? `${c.name} at ${c.outlet}` : c.name);
  const own = recent.find((p) => p.contactId === contact.id);
  if (own) {
    warnings.push({ code: 'recent-pitch', message: `You pitched ${at(contact)} on ${own.sentAt.slice(0, 10)}` });
  } else {
    const outletPitch = recent.find((p) => p.contactId !== contact.id && sameOutlet(byId.get(p.contactId)?.outlet, contact.outlet));
    if (outletPitch) {
      const other = byId.get(outletPitch.contactId);
      warnings.push({ code: 'recent-outlet-pitch', message: `You pitched ${at(other)} on ${outletPitch.sentAt.slice(0, 10)}` });
    }
  }
  return warnings;
}
