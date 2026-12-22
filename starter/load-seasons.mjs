#!/usr/bin/env node
// Loads starter windows into PR Desk on the Mini, once each:
//   node starter/load-seasons.mjs [starter/seasons-2027.json]
// Brands are matched by name, and only live brands count. A window already in Seasons
// (same name and start, in any state, dismissed included) is left alone.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const getJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
};
const key = (w) => `${w.name.trim().toLowerCase()}|${w.start}`;

export async function loadSeasons({ deskUrl, windows }) {
  const brands = (await getJson(`${deskUrl}/api/brands`)).filter((b) => b.status === 'live');
  const known = new Set();
  for (const status of ['accepted', 'suggested', 'dismissed']) for (const w of await getJson(`${deskUrl}/api/seasons?status=${status}`)) known.add(key(w));
  const report = [];
  for (const { brands: names = [], ...w } of windows) {
    if (known.has(key(w))) { report.push({ name: w.name, result: 'already there' }); continue; }
    const brandIds = names.map((n) => brands.find((b) => b.name === n)?.id).filter(Boolean);
    if (names.length && !brandIds.length) { report.push({ name: w.name, result: `skipped: no live brand (${names.join(', ')})` }); continue; }
    const res = await fetch(`${deskUrl}/api/seasons`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...w, brandIds }) });
    const body = await res.json().catch(() => ({}));
    report.push({ name: w.name, result: res.status === 201 ? 'added' : `refused: ${body.error ?? res.status}` });
    known.add(key(w));
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] ?? fileURLToPath(new URL('./seasons-2027.json', import.meta.url));
  loadSeasons({ deskUrl: process.env.PR_DESK_URL ?? 'http://127.0.0.1:5195', windows: JSON.parse(await readFile(file, 'utf8')) })
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((err) => { console.error(err.message); process.exit(1); });
}
