import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';

export const BRAND_KINDS = ['personal', 'project'];
export const BRAND_STATUSES = ['in progress', 'launching soon', 'live'];
const PERSONAL = new Set(['bianca east']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const key = (name) => text(name).toLowerCase();

function clean(body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const pick = (k, fallback = '') => (has(k) ? text(body[k]) : current[k] ?? fallback);
  const b = {
    name: pick('name'),
    kind: pick('kind'),
    url: pick('url'),
    oneLine: pick('oneLine'),
    bio: pick('bio'),
    pressEmail: pick('pressEmail'),
    status: pick('status', 'in progress'),
  };
  if (!b.name) throw new InputError(400, 'A brand needs a name');
  if (!BRAND_KINDS.includes(b.kind)) throw new InputError(400, `Kind must be one of: ${BRAND_KINDS.join(', ')}`);
  if (!BRAND_STATUSES.includes(b.status)) throw new InputError(400, `Status must be one of: ${BRAND_STATUSES.join(', ')}`);
  if (b.url && !/^https:\/\/\S+$/.test(b.url)) throw new InputError(400, 'The link must start with https://');
  if (b.pressEmail && !EMAIL.test(b.pressEmail)) throw new InputError(400, 'That press email is not an address');
  return b;
}

function checkNameFree(data, name, exceptId) {
  if (data.brands.some((b) => b.id !== exceptId && key(b.name) === key(name))) {
    throw new InputError(409, `There is already a brand called ${name}`);
  }
}

export function addBrand(data, body, { now = () => new Date(), newId = randomUUID } = {}) {
  const fields = clean(body ?? {});
  checkNameFree(data, fields.name);
  const at = now().toISOString();
  const brand = { id: newId(), ...fields, createdAt: at, updatedAt: at };
  data.brands.push(brand);
  return brand;
}

export function editBrand(data, id, body, { now = () => new Date() } = {}) {
  const brand = data.brands.find((b) => b.id === id);
  if (!brand) throw new InputError(404, 'No brand with that id');
  const fields = clean(body ?? {}, brand);
  checkNameFree(data, fields.name, id);
  return Object.assign(brand, fields, { updatedAt: now().toISOString() });
}

export function requireBrand(data, brandId) {
  const brand = data.brands.find((b) => b.id === brandId);
  if (!brand) throw new InputError(400, 'Pick a brand');
  return brand;
}

// Before brands existed, angles and pitches carried a free-text "project".
// Turn each name into a brand (matching existing ones by name) and link to it.
export function migrateBrands(data, { now = () => new Date(), newId = randomUUID } = {}) {
  let changed = false;
  for (const record of [...data.angles, ...data.pitches]) {
    if (!Object.hasOwn(record, 'project')) continue;
    const name = text(record.project);
    if (name && !record.brandId) {
      let brand = data.brands.find((b) => key(b.name) === key(name));
      if (!brand) brand = addBrand(data, { name, kind: PERSONAL.has(key(name)) ? 'personal' : 'project' }, { now, newId });
      record.brandId = brand.id;
    }
    delete record.project;
    changed = true;
  }
  return changed;
}
