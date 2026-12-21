#!/usr/bin/env node
// Margot's pitch scout helper. It gathers raw requests; Margot judges the fit and writes the finds.
//   node scout/scout.mjs context            -> Bianca's brands and story angles, to match against
//   node scout/scout.mjs requests           -> new #journorequest-style posts on Bluesky since the last run
//   node scout/scout.mjs digests [file]     -> queries from PR request emails in Mail's "PR requests" mailbox
//                                             (or from a saved text file, to check one by hand)
//   node scout/scout.mjs queries            -> web searches for Margot to run (podcasts, contributor calls,
//                                             features, speaking, awards), for live brands only
//   node scout/scout.mjs post finds.json    -> sends Margot's finds to PR Desk (at most 5 a day are kept)
//   node scout/scout.mjs finds              -> open finds, marked needsNotes if requirements or ideas are missing
//   node scout/scout.mjs note notes.json    -> adds requirements and ideas to finds already filed
//   node scout/scout.mjs mentions           -> web searches for the names Bianca approved (none set = none)
//   node scout/scout.mjs post-mentions m.json -> files mentions Margot found (at most 5 a day are kept)
//   node scout/scout.mjs done               -> records this run, so tomorrow starts here
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromBluesky } from './requests.mjs';
import { PAID, fromMessages, readMailbox } from './digests.mjs';
import { webQueries } from './web.mjs';
import { mentionQueries } from '../mentions.js';

const DAY_MS = 24 * 60 * 60 * 1000;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

export async function context({ deskUrl }) {
  const [brands, angles, research] = await Promise.all([
    getJson(`${deskUrl}/api/brands`), getJson(`${deskUrl}/api/angles`), getJson(`${deskUrl}/api/terms`).catch(() => ({ terms: [] })),
  ]);
  return {
    // Bianca's research terms, for writing ideas only. Unpublished: never put them in web searches.
    terms: research.terms.map((t) => ({ name: t.name, kind: t.kind, about: t.about.slice(0, 240), aiDrafted: t.drafted.includes('about') })),
    brands: brands.map((b) => ({
      id: b.id, name: b.name, kind: b.kind, status: b.status, live: b.status === 'live', oneLine: b.oneLine, url: b.url,
      angles: angles.filter((a) => a.brandId === b.id).map((a) => ({ id: a.id, title: a.title, hook: a.hook })),
    })),
  };
}

// Pay-to-be-featured offers never reach the inbox.
export function screenFinds(finds) {
  const keep = [];
  const held = [];
  for (const f of finds) {
    if (PAID.test(`${f.title ?? ''}\n${f.request ?? ''}`)) held.push({ title: f.title, result: 'skipped: looks paid' });
    else keep.push(f);
  }
  return { keep, held };
}

const RESULT = { 201: 'added', 409: 'duplicate', 429: 'over limit' };

export async function postFinds({ deskUrl, key, finds }) {
  const report = [];
  for (const find of finds) {
    const res = await fetch(`${deskUrl}/api/margot/opportunities`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(find),
    });
    const body = await res.json().catch(() => ({}));
    const known = res.status === 409 && /already seen/i.test(body.error ?? '') ? 'duplicate' : null;
    const result = res.status === 409 && !known ? `refused: ${body.error}` : RESULT[res.status];
    report.push({ title: find.title, result: result ?? `refused: ${body.error ?? res.status}` });
  }
  return report;
}

export async function openFinds({ deskUrl }) {
  return (await getJson(`${deskUrl}/api/opportunities`)).map((o) => ({
    id: o.id, title: o.title, brand: o.brand?.name ?? null, angle: o.angle, sourceUrl: o.sourceUrl, sourceRef: o.sourceRef,
    request: o.request, deadline: o.deadline, needsNotes: !(o.requirements?.length && o.ideas?.length),
  }));
}

export async function noteFinds({ deskUrl, key, notes }) {
  const report = [];
  for (const { id, ...fields } of notes) {
    const res = await fetch(`${deskUrl}/api/margot/opportunities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(fields),
    });
    const body = await res.json().catch(() => ({}));
    report.push({ id, result: res.ok ? 'noted' : `refused: ${body.error ?? res.status}` });
  }
  return report;
}

// Only the names Bianca put on her watch list; with none, there is nothing to search.
export async function mentionSearches({ deskUrl }) {
  return mentionQueries({ mentionWatch: await getJson(`${deskUrl}/api/mentions/watch`) });
}

export async function postMentions({ deskUrl, key, mentions }) {
  const report = [];
  for (const m of mentions) {
    const res = await fetch(`${deskUrl}/api/margot/mentions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(m),
    });
    const body = await res.json().catch(() => ({}));
    report.push({ title: m.title, result: RESULT[res.status] ?? `refused: ${body.error ?? res.status}` });
  }
  return report;
}

export async function readState(file, now = new Date()) {
  try {
    return new Date(JSON.parse(await readFile(file, 'utf8')).lastRun);
  } catch (err) {
    if (err.code === 'ENOENT') return new Date(now.getTime() - DAY_MS);
    throw err;
  }
}

export async function writeState(file, now = new Date()) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify({ lastRun: now.toISOString() }) + '\n');
  await rename(`${file}.tmp`, file);
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const STATE = process.env.PITCH_SCOUT_STATE ?? path.join(ROOT, 'data', 'scout-state.json');

async function main([cmd, arg]) {
  const env = process.env;
  const deskUrl = env.PR_DESK_URL ?? 'http://127.0.0.1:5195';
  let out;
  if (cmd === 'context') {
    out = await context({ deskUrl });
  } else if (cmd === 'requests') {
    out = await fromBluesky({
      base: env.BLUESKY_SEARCH_URL ?? 'https://public.api.bsky.app',
      since: await readState(STATE),
      tags: (env.BLUESKY_REQUEST_TAGS ?? 'journorequest,prrequest,mediarequest').split(',').map((t) => t.trim()).filter(Boolean),
      login: { handle: env.BLUESKY_HANDLE, appPassword: env.BLUESKY_APP_PASSWORD },
    });
  } else if (cmd === 'queries') {
    out = webQueries(await context({ deskUrl }));
  } else if (cmd === 'digests') {
    const messages = arg
      ? [{ messageId: `<file:${path.basename(arg)}>`, subject: path.basename(arg), sender: '', received: new Date().toISOString(), content: await readFile(arg, 'utf8') }]
      : await readMailbox({ mailbox: env.PR_REQUESTS_MAILBOX ?? 'PR requests', since: await readState(STATE) });
    out = fromMessages(messages);
  } else if (cmd === 'post') {
    if (!env.PR_DESK_MARGOT_KEY) throw new Error('Set PR_DESK_MARGOT_KEY');
    const { keep, held } = screenFinds(JSON.parse(await readFile(arg, 'utf8')));
    out = [...await postFinds({ deskUrl, key: env.PR_DESK_MARGOT_KEY, finds: keep }), ...held];
  } else if (cmd === 'finds') {
    out = await openFinds({ deskUrl });
  } else if (cmd === 'note') {
    if (!env.PR_DESK_MARGOT_KEY) throw new Error('Set PR_DESK_MARGOT_KEY');
    out = await noteFinds({ deskUrl, key: env.PR_DESK_MARGOT_KEY, notes: JSON.parse(await readFile(arg, 'utf8')) });
  } else if (cmd === 'mentions') {
    out = await mentionSearches({ deskUrl });
  } else if (cmd === 'post-mentions') {
    if (!env.PR_DESK_MARGOT_KEY) throw new Error('Set PR_DESK_MARGOT_KEY');
    out = await postMentions({ deskUrl, key: env.PR_DESK_MARGOT_KEY, mentions: JSON.parse(await readFile(arg, 'utf8')) });
  } else if (cmd === 'done') {
    await writeState(STATE);
    out = { recorded: STATE };
  } else {
    console.error('Usage: scout.mjs context | requests | digests [file] | queries | post <finds.json> | finds | note <notes.json> | mentions | post-mentions <mentions.json> | done');
    process.exit(2);
  }
  console.log(JSON.stringify(out, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
}
