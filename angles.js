import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const list = (v) => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const a = {
    brandId: has('brandId') ? text(body.brandId) : current.brandId,
    title: has('title') ? text(body.title) : current.title,
    hook: has('hook') ? text(body.hook) : current.hook ?? '',
    story: has('story') ? text(body.story) : current.story ?? '',
    proofPoints: has('proofPoints') ? list(body.proofPoints) : current.proofPoints ?? [],
    pressKitSection: has('pressKitSection') ? text(body.pressKitSection) : current.pressKitSection ?? '',
  };
  requireBrand(data, a.brandId);
  if (!a.title) throw new InputError(400, 'An angle needs a title');
  return a;
}

export function addAngle(data, body, { now = () => new Date(), newId = randomUUID } = {}) {
  const at = now().toISOString();
  const angle = { id: newId(), ...clean(data, body ?? {}), createdAt: at, updatedAt: at };
  data.angles.push(angle);
  return angle;
}

export function editAngle(data, id, body, { now = () => new Date() } = {}) {
  const angle = data.angles.find((a) => a.id === id);
  if (!angle) throw new InputError(404, 'No angle with that id');
  return Object.assign(angle, clean(data, body ?? {}, angle), { updatedAt: now().toISOString() });
}
