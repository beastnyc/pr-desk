import { InputError } from './errors.js';

// A short media deck for one brand, built from what PR Desk already has.
// Only live brands get one (same rule as the site: nothing unlaunched goes out).
const MAX_ANGLES = 3;
const MAX_COVERAGE = 6;
const MAX_STORIES = 3;

export function deckOf(data, brandId, { angleIds } = {}) {
  const brand = data.brands.find((b) => b.id === brandId);
  if (!brand) throw new InputError(404, 'No brand with that id');
  if (brand.status !== 'live') throw new InputError(409, `${brand.name} isn't live yet, so it doesn't get a deck`);
  const own = data.angles.filter((a) => a.brandId === brand.id);
  const chosen = angleIds?.length
    ? angleIds.map((id) => own.find((a) => a.id === id)).filter(Boolean)
    : own;
  const angles = chosen.slice(0, MAX_ANGLES)
    .map(({ id, title, hook, story, proofPoints }) => ({ id, title, hook, story, proofPoints: proofPoints ?? [] }));
  const seen = data.coverage
    .filter((c) => c.brandId === brand.id)
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_COVERAGE)
    .map(({ outlet, title, url, date, type }) => ({ outlet, title, url, date, type }));
  const stories = (data.stories ?? [])
    .filter((s) => s.brandId === brand.id && s.inDeck)
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, MAX_STORIES)
    .map(({ title, story }) => ({ title, story }));
  const slides = [
    { kind: 'cover', title: brand.name, oneLine: brand.oneLine ?? '', url: brand.url ?? '' },
    brand.bio ? { kind: 'about', bio: brand.bio } : null,
    angles.length ? { kind: 'angles', angles } : null,
    stories.length ? { kind: 'stories', stories } : null,
    seen.length ? { kind: 'seen', items: seen } : null,
    { kind: 'contact', email: brand.pressEmail ?? '', url: brand.url ?? '' },
  ].filter(Boolean);
  return { brand: { id: brand.id, name: brand.name }, slides, available: own.map(({ id, title }) => ({ id, title })) };
}
