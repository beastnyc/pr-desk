import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { addContact, ROLES } from './contacts.js';
import { addPitch } from './pitches.js';
import { isDay } from './dates.js';

// Places Margot finds pitch openings. "email" = a digest such as HARO; "web" = her web search.
export const SOURCES = ['bluesky', 'email', 'web'];
// How you reach the person: an email address, or an https page (a form, a booking link, a profile to DM).
export const ROUTES = ['email', 'form', 'link', 'dm'];
export const MAX_PER_DAY = 5;
// What Margot can suggest you propose for an opening.
export const IDEA_FORMATS = ['talk', 'workshop', 'panel', 'episode', 'essay', 'story', 'other'];
const MAX_REQUIREMENTS = 10;
const MAX_IDEAS = 5;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

// The call's rules in short lines (deadline, format, length, who can apply).
function cleanRequirements(v) {
  return (Array.isArray(v) ? v : []).map((r) => text(r).slice(0, 300)).filter(Boolean).slice(0, MAX_REQUIREMENTS);
}

// Margot's suggestions for what you could offer: a format, a working title and one or two lines.
function cleanIdeas(v) {
  return (Array.isArray(v) ? v : []).slice(0, MAX_IDEAS).map((i) => {
    const format = text(i?.format);
    const title = text(i?.title).slice(0, 160);
    if (!IDEA_FORMATS.includes(format)) throw new InputError(400, `An idea's format must be one of: ${IDEA_FORMATS.join(', ')}`);
    if (!title) throw new InputError(400, 'An idea needs a title');
    const terms = (Array.isArray(i?.terms) ? i.terms : []).map((t) => text(t).slice(0, 120)).filter(Boolean).slice(0, 3);
    return { format, title, pitch: text(i?.pitch).slice(0, 600), terms };
  });
}

function findOpp(data, id) {
  const o = data.opportunities.find((x) => x.id === id);
  if (!o) throw new InputError(404, 'No opportunity with that id');
  return o;
}

// Margot files one find. She must show where it came from and how to reach them;
// she never invents an address, and nobody marked do not contact gets through.
export function addOpportunity(data, body = {}, { now = () => new Date(), today, newId = randomUUID } = {}) {
  data.opportunities ??= [];
  const source = text(body.source);
  if (!SOURCES.includes(source)) throw new InputError(400, `Source must be one of: ${SOURCES.join(', ')}`);
  // Where it came from: an https link, or for an email digest, which email and which query in it.
  const sourceUrl = text(body.sourceUrl) || null;
  const sourceRef = source === 'email' ? text(body.sourceRef) || null : null;
  if (sourceUrl ? !isHttps(sourceUrl) : !sourceRef) {
    throw new InputError(400, source === 'email' ? 'A find from an email needs its link or email reference' : 'A find needs the https link where you saw it');
  }
  const seenKey = sourceUrl ?? sourceRef;
  const title = text(body.title);
  if (!title) throw new InputError(400, 'A find needs a title');
  const brandId = requireBrand(data, text(body.brandId)).id;
  const angleId = text(body.angleId) || null;
  if (angleId && !data.angles.some((a) => a.id === angleId)) throw new InputError(400, 'No angle with that id');
  const kind = text(body.contact?.kind);
  const value = text(body.contact?.value);
  if (!ROUTES.includes(kind)) throw new InputError(400, `A find needs a way to reach them (${ROUTES.join(', ')})`);
  if (kind === 'email' ? !EMAIL.test(value) : !isHttps(value)) throw new InputError(400, kind === 'email' ? 'That email is not an address' : 'The contact link must be https');
  const deadline = text(body.deadline);
  if (deadline && !isDay(deadline)) throw new InputError(400, 'Deadline must be YYYY-MM-DD');
  const role = ROLES.includes(text(body.role)) ? text(body.role) : 'journalist';
  const requirements = cleanRequirements(body.requirements);
  const ideas = cleanIdeas(body.ideas);
  if (data.opportunities.some((o) => (o.sourceUrl ?? o.sourceRef) === seenKey)) throw new InputError(409, 'Already seen this one');
  if (kind === 'email') {
    const blocked = data.contacts.find((c) => c.doNotContact && c.email.toLowerCase() === value.toLowerCase());
    if (blocked) throw new InputError(409, `${blocked.name} is marked do not contact`);
  }
  if (data.opportunities.filter((o) => o.foundOn === today).length >= MAX_PER_DAY) {
    throw new InputError(429, `Margot already filed ${MAX_PER_DAY} finds today`);
  }
  const at = now().toISOString();
  const opp = {
    id: newId(), source, sourceUrl, sourceRef, title, request: text(body.request), outlet: text(body.outlet),
    requester: text(body.requester), role, brandId, angleId, whyFit: text(body.whyFit), deadline: deadline || null,
    contact: { kind, value }, requirements, ideas, draftSubject: text(body.draftSubject), draftBody: text(body.draftBody),
    status: 'new', pitchId: null, foundOn: today, createdAt: at, updatedAt: at,
  };
  data.opportunities.push(opp);
  return opp;
}

export function openOpportunities(data, { today, brandId } = {}) {
  const brands = new Map(data.brands.map((b) => [b.id, b]));
  const angles = new Map(data.angles.map((a) => [a.id, a]));
  return (data.opportunities ?? [])
    .filter((o) => o.status === 'new' && (!o.deadline || o.deadline >= today) && (!brandId || o.brandId === brandId))
    .sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.createdAt.localeCompare(b.createdAt))
    .map((o) => ({
      ...o,
      brand: brands.has(o.brandId) ? { id: o.brandId, name: brands.get(o.brandId).name } : null,
      angle: o.angleId ? angles.get(o.angleId)?.title ?? null : null,
    }));
}

function contactFor(data, o, opts) {
  if (o.contact.kind === 'email') {
    const known = data.contacts.find((c) => c.email.toLowerCase() === o.contact.value.toLowerCase());
    if (known?.doNotContact) throw new InputError(409, `${known.name} is marked do not contact`);
    if (known) return known;
  }
  return addContact(data, {
    name: o.requester || o.outlet || 'Unknown',
    outlet: o.outlet,
    role: o.role,
    email: o.contact.kind === 'email' ? o.contact.value : '',
    links: o.contact.kind === 'email' ? [] : [o.contact.value],
    notes: `Found by Margot: ${o.sourceUrl ?? o.sourceRef}`,
  }, opts);
}

// You chose to go for it: it becomes a pitch (an idea, or Margot's labelled draft) for you to finish and approve.
export function useOpportunity(data, id, { now = () => new Date() } = {}) {
  const o = findOpp(data, id);
  if (o.status !== 'new') throw new InputError(409, `This find is already ${o.status}`);
  const contact = contactFor(data, o, { now });
  const draft = Boolean(o.draftSubject && o.draftBody);
  const result = addPitch(data, {
    contactId: contact.id, brandId: o.brandId, angleId: o.angleId ?? '',
    subject: draft ? o.draftSubject : '', body: draft ? o.draftBody : '',
  }, { now });
  result.pitch.opportunityId = o.id;
  if (draft) result.pitch.draftedBy = 'margot';
  result.pitch.margotNote = o.whyFit;
  result.pitch.sourceUrl = o.sourceUrl;
  if (!draft) result.pitch.subject = '';
  o.status = 'used';
  o.pitchId = result.pitch.id;
  o.updatedAt = now().toISOString();
  return { opportunity: o, pitch: result.pitch, warnings: result.warnings };
}

// Margot adds what the call asks for and her ideas to a find she already filed.
export function noteOpportunity(data, id, body = {}, { now = () => new Date() } = {}) {
  const o = findOpp(data, id);
  if (o.status !== 'new') throw new InputError(409, `This find is already ${o.status}`);
  if (Object.hasOwn(body, 'requirements')) o.requirements = cleanRequirements(body.requirements);
  if (Object.hasOwn(body, 'ideas')) o.ideas = cleanIdeas(body.ideas);
  o.updatedAt = now().toISOString();
  return o;
}

export function dismissOpportunity(data, id, { now = () => new Date() } = {}) {
  const o = findOpp(data, id);
  if (o.status !== 'new') throw new InputError(409, `This find is already ${o.status}`);
  o.status = 'dismissed';
  o.updatedAt = now().toISOString();
  return o;
}
