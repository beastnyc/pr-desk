import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { isDay } from './dates.js';

// Wins: pieces that ran. The press kit's "As seen in" and the pitch deck read from these.
export const COVERAGE_TYPES = ['article', 'podcast', 'quote', 'mention', 'video', 'talk'];

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const pitchId = has('pitchId') ? text(body.pitchId) || null : current.pitchId ?? null;
  const pitch = pitchId ? data.pitches.find((p) => p.id === pitchId) : null;
  if (pitchId && !pitch) throw new InputError(400, 'No pitch with that id');
  const brandText = has('brandId') ? text(body.brandId) : current.brandId ?? '';
  const c = {
    pitchId,
    brandId: requireBrand(data, brandText || pitch?.brandId || '').id,
    outlet: has('outlet') ? text(body.outlet) : current.outlet,
    title: has('title') ? text(body.title) : current.title,
    url: has('url') ? text(body.url) : current.url ?? '',
    date: has('date') ? text(body.date) : current.date,
    type: has('type') ? text(body.type) : current.type,
  };
  if (!c.outlet) throw new InputError(400, 'Which outlet ran it?');
  if (!c.title) throw new InputError(400, 'Give the piece a title');
  if (c.url && !isHttps(c.url)) throw new InputError(400, 'The link must start with https://');
  if (!isDay(c.date)) throw new InputError(400, 'Date must be YYYY-MM-DD');
  if (!COVERAGE_TYPES.includes(c.type)) throw new InputError(400, `Type must be one of: ${COVERAGE_TYPES.join(', ')}`);
  return c;
}

export function addCoverage(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  const at = now().toISOString();
  const item = { id: newId(), ...clean(data, body), createdAt: at, updatedAt: at };
  data.coverage.push(item);
  return item;
}

export function editCoverage(data, id, body = {}, { now = () => new Date() } = {}) {
  const item = data.coverage.find((c) => c.id === id);
  if (!item) throw new InputError(404, 'No coverage with that id');
  Object.assign(item, clean(data, body, item), { updatedAt: now().toISOString() });
  return item;
}

export function listCoverage(data, { brandId } = {}) {
  return data.coverage
    .filter((c) => !brandId || c.brandId === brandId)
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map((c) => {
      const brand = data.brands.find((b) => b.id === c.brandId);
      const pitch = c.pitchId ? data.pitches.find((p) => p.id === c.pitchId) : null;
      return { ...c, brand: brand ? { id: brand.id, name: brand.name } : null, pitch: pitch ? { id: pitch.id, subject: pitch.subject } : null };
    });
}
