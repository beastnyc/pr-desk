import { InputError } from './errors.js';
import { isDay } from './dates.js';

// One strategy page per brand: how it should be seen, what it is trying to achieve,
// who it is for, and what it says. Every pitch, talk and post works from it.
const text = (v, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const lines = (v, cap, max = 300) => (Array.isArray(v) ? v : []).map((x) => text(x, max)).filter(Boolean).slice(0, cap);
const EMPTY = () => ({ positioning: '', differentiators: [], objectives: [], audiences: [], coreMessage: '', proofPoints: [], say: [], avoid: [], updatedAt: null });

const CLEAN = {
  positioning: (v) => text(v),
  differentiators: (v) => lines(v, 10),
  objectives: (v) => (Array.isArray(v) ? v : [])
    .map((o) => ({ text: text(o?.text, 300), by: isDay(text(o?.by)) ? text(o.by) : null }))
    .filter((o) => o.text).slice(0, 10),
  audiences: (v) => (Array.isArray(v) ? v : [])
    .map((a) => ({ name: text(a?.name, 120), wants: text(a?.wants, 300) }))
    .filter((a) => a.name).slice(0, 8),
  coreMessage: (v) => text(v),
  proofPoints: (v) => lines(v, 10),
  say: (v) => lines(v, 12, 120),
  avoid: (v) => lines(v, 12, 120),
};

function requireBrandId(data, brandId) {
  if (!data.brands.some((b) => b.id === brandId)) throw new InputError(404, 'No brand with that id');
}

export function strategyOf(data, brandId) {
  requireBrandId(data, brandId);
  return { brandId, ...EMPTY(), ...(data.strategies?.[brandId] ?? {}) };
}

export function saveStrategy(data, brandId, body = {}, { now = () => new Date() } = {}) {
  requireBrandId(data, brandId);
  data.strategies ??= {};
  const s = { ...EMPTY(), ...(data.strategies[brandId] ?? {}) };
  for (const [k, clean] of Object.entries(CLEAN)) if (Object.hasOwn(body, k)) s[k] = clean(body[k]);
  s.updatedAt = now().toISOString();
  data.strategies[brandId] = s;
  return { brandId, ...s };
}
