import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';
import { requireBrand } from './brands.js';
import { seasonIdFrom } from './seasons.js';

// The story bank: your own stories and anecdotes, in your words, ready for pitches,
// interviews and the deck. A story goes in a deck only when you pick it.
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function clean(data, body, current = {}) {
  const has = (k) => Object.hasOwn(body, k);
  const title = has('title') ? text(body.title, 160) : current.title;
  if (!title) throw new InputError(400, 'A story needs a title');
  const story = has('story') ? text(body.story, 6000) : current.story;
  if (!story) throw new InputError(400, 'Write the story itself, in your words');
  const brandId = has('brandId') ? (text(body.brandId) ? requireBrand(data, text(body.brandId)).id : null) : current.brandId ?? null;
  const angleId = has('angleId') ? text(body.angleId) || null : current.angleId ?? null;
  if (angleId && !(data.angles ?? []).some((a) => a.id === angleId && a.brandId === brandId)) {
    throw new InputError(400, "That angle isn't one of this story's brand's angles");
  }
  const terms = has('terms') ? (Array.isArray(body.terms) ? body.terms.map((t) => text(t, 120)).filter(Boolean).slice(0, 3) : []) : current.terms ?? [];
  const inDeck = has('inDeck') ? body.inDeck === true : current.inDeck ?? false;
  return { title, story, brandId, angleId, terms, inDeck, seasonId: seasonIdFrom(data, body, current) };
}

export function addStory(data, body = {}, { now = () => new Date(), newId = randomUUID } = {}) {
  data.stories ??= [];
  const at = now().toISOString();
  const story = { id: newId(), ...clean(data, body), createdAt: at, updatedAt: at };
  data.stories.push(story);
  return story;
}

export function editStory(data, id, body = {}, { now = () => new Date() } = {}) {
  const story = (data.stories ?? []).find((s) => s.id === id);
  if (!story) throw new InputError(404, 'No story with that id');
  return Object.assign(story, clean(data, body, story), { updatedAt: now().toISOString() });
}

export function listStories(data, { brandId } = {}) {
  return (data.stories ?? [])
    .filter((s) => !brandId || s.brandId === brandId)
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
}
