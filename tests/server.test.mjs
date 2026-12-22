import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../server.js';
import { createStore } from '../store.js';

async function withServer(fn) {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { await new Promise((r) => server.close(r)); }
}

test('GET /health says ok and counts each record type', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, counts: { brands: 0, contacts: 0, angles: 0, pitches: 0, coverage: 0, opportunities: 0 } });
  });
});

test('home page returns HTML titled PR Desk', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(await res.text(), /<title>PR Desk<\/title>/);
  });
});

test('unknown paths return 404', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/nope`)).status, 404);
    assert.equal((await fetch(`${base}/api/nope`)).status, 404);
  });
});

async function call(base, method, url, body) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

test('contacts API: add, list, edit, warnings, errors', async () => {
  await withServer(async (base) => {
    const added = await call(base, 'POST', '/api/contacts', { name: 'Ana', role: 'journalist', outlet: 'The Cut' });
    assert.equal(added.status, 201);
    const id = added.body.id;
    assert.ok(id);

    const list = await call(base, 'GET', '/api/contacts');
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.map((c) => c.name), ['Ana']);

    const edited = await call(base, 'PATCH', `/api/contacts/${id}`, { doNotContact: true });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.doNotContact, true);

    const warnings = await call(base, 'GET', `/api/contacts/${id}/warnings`);
    assert.deepEqual(warnings.body.map((w) => w.code), ['do-not-contact']);

    assert.equal((await call(base, 'POST', '/api/contacts', { role: 'editor' })).status, 400);
    assert.equal((await call(base, 'PATCH', '/api/contacts/nope', { name: 'x' })).status, 404);

    const health = await call(base, 'GET', '/health');
    assert.equal(health.body.counts.contacts, 1);
  });
});

test('contacts are listed by name', async () => {
  await withServer(async (base) => {
    for (const name of ['zoe', 'Ana', 'Mo']) await call(base, 'POST', '/api/contacts', { name, role: 'editor' });
    const list = await call(base, 'GET', '/api/contacts');
    assert.deepEqual(list.body.map((c) => c.name), ['Ana', 'Mo', 'zoe']);
  });
});

test('contacts come back with their group, so the screen can filter by type', async () => {
  await withServer(async (base) => {
    await call(base, 'POST', '/api/contacts', { name: 'Ana', role: 'journalist' });
    await call(base, 'POST', '/api/contacts', { name: 'Kai', role: 'creator' });
    const list = await call(base, 'GET', '/api/contacts');
    assert.deepEqual(list.body.map((c) => [c.name, c.group]), [['Ana', 'press'], ['Kai', 'creators']]);
  });
});

test('home page has a Contacts screen', async () => {
  await withServer(async (base) => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /id="view-contacts"/);
    assert.match(html, /id="contact-form"/);
    const js = await fetch(`${base}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
  });
});

test('pitches API: create with warnings, edit, move, undo, board', async () => {
  await withServer(async (base) => {
    const c = (await call(base, 'POST', '/api/contacts', { name: 'Ana', role: 'editor', email: 'ana@example.com' })).body;
    const brand = await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal' });
    assert.equal(brand.status, 201);
    assert.equal((await call(base, 'GET', '/api/brands')).body[0].name, 'Bianca East');
    assert.equal((await call(base, 'PATCH', `/api/brands/${brand.body.id}`, { status: 'live' })).body.status, 'live');
    const angle = await call(base, 'POST', '/api/angles', { brandId: brand.body.id, title: 'Lifelong amateur' });
    assert.equal(angle.status, 201);
    assert.equal((await call(base, 'GET', '/api/angles')).body.length, 1);
    assert.equal((await call(base, 'PATCH', `/api/angles/${angle.body.id}`, { hook: 'h' })).body.hook, 'h');

    const made = await call(base, 'POST', '/api/pitches', { contactId: c.id, brandId: brand.body.id, angleId: angle.body.id });
    assert.equal(made.status, 201);
    assert.deepEqual(made.body.warnings, []);
    const id = made.body.pitch.id;

    const edited = await call(base, 'PATCH', `/api/pitches/${id}`, { subject: 'S', body: 'B' });
    assert.equal(edited.body.status, 'draft');

    assert.equal((await call(base, 'POST', `/api/pitches/${id}/status`, { status: 'sent' })).status, 409);
    assert.equal((await call(base, 'POST', `/api/pitches/${id}/status`, { status: 'idea' })).body.status, 'idea');
    assert.equal((await call(base, 'POST', `/api/pitches/${id}/undo`)).body.status, 'draft');

    const board = await call(base, 'GET', `/api/board?brand=${brand.body.id}`);
    assert.equal(board.body.columns.draft[0].id, id);
    assert.match(board.body.columns.draft[0].mailto, /^mailto:ana@example\.com\?subject=S&body=B$/);
    assert.equal((await call(base, 'PATCH', '/api/pitches/nope', { body: 'x' })).status, 404);
  });
});

test('home page has a Pitches screen', async () => {
  await withServer(async (base) => {
    const html = await (await fetch(`${base}/`)).text();
    for (const id of ['view-board', 'board', 'pitch-form', 'view-angles', 'angle-form', 'brand-switch', 'brand-form']) {
      assert.match(html, new RegExp(`id="${id}"`), id);
    }
  });
});

async function withKeyServer(key, fn) {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store, margotKey: key });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { await new Promise((r) => server.close(r)); }
}
const bearer = (base, url, key, body, method = 'POST') => fetch(`${base}${url}`, {
  method, headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body ?? {}),
}).then(async (r) => ({ status: r.status, body: await r.json() }));

test('approval API: approve makes it ready; Margot endpoint needs the key and files drafts only', async () => {
  await withKeyServer('margot-secret', async (base) => {
    const brand = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal' })).body;
    const c = (await call(base, 'POST', '/api/contacts', { name: 'Ana', role: 'editor', email: 'ana@example.com' })).body;
    const mine = (await call(base, 'POST', '/api/pitches', { contactId: c.id, brandId: brand.id, subject: 'S', body: 'B' })).body.pitch;
    const ok = await call(base, 'POST', `/api/pitches/${mine.id}/approve`);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.status, 'ready');

    const draft = { contactId: c.id, brandId: brand.id, subject: 'M', body: 'Margot text' };
    assert.equal((await bearer(base, '/api/margot/pitches', null, draft)).status, 401);
    assert.equal((await bearer(base, '/api/margot/pitches', 'wrong', draft)).status, 401);
    const filed = await bearer(base, '/api/margot/pitches', 'margot-secret', draft);
    assert.equal(filed.status, 201);
    assert.equal(filed.body.pitch.draftedBy, 'margot');

    // Margot's key can't be used to approve
    const tried = await bearer(base, `/api/pitches/${filed.body.pitch.id}/approve`, 'margot-secret');
    assert.equal(tried.status, 403);
    const board = await call(base, 'GET', '/api/board');
    assert.equal(board.body.columns.draft[0].draftedBy, 'margot');
  });
});

test('with no Margot key set, her endpoint is switched off', async () => {
  await withKeyServer('', async (base) => {
    const r = await bearer(base, '/api/margot/pitches', 'anything', {});
    assert.equal(r.status, 503);
  });
});

test('GET /api/today lists follow-ups due on the Mini\'s date, and followed-up records the one follow-up', async () => {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-today-')) });
  const server = createServer({ store, now: () => new Date('2026-12-28T15:00:00Z') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const brand = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal' })).body;
    const contact = (await call(base, 'POST', '/api/contacts', { name: 'Sam', role: 'journalist', email: 'sam@example.com' })).body;
    const { pitch } = (await call(base, 'POST', '/api/pitches', { contactId: contact.id, brandId: brand.id, subject: 'S', body: 'B' })).body;
    await call(base, 'POST', `/api/pitches/${pitch.id}/approve`);
    await call(base, 'POST', `/api/pitches/${pitch.id}/status`, { status: 'sent', sentOn: '2026-12-18' });
    const today = (await call(base, 'GET', '/api/today')).body;
    assert.equal(today.today, '2026-12-28');
    assert.deepEqual(today.followUpsDue.map((p) => p.id), [pitch.id]);
    assert.equal((await call(base, 'GET', `/api/today?brand=nope`)).body.followUpsDue.length, 0);
    const done = await call(base, 'POST', `/api/pitches/${pitch.id}/followed-up`, { on: '2026-12-28' });
    assert.equal(done.status, 200);
    assert.equal(done.body.followUpOn, '2027-01-04');
    assert.equal((await call(base, 'POST', `/api/pitches/${pitch.id}/followed-up`, { on: '2026-12-28' })).status, 409);
    assert.equal((await call(base, 'GET', '/api/today')).body.followUpsDue.length, 0);
  } finally { await new Promise((r) => server.close(r)); }
});

test('Margot files finds with her key; you Use or Dismiss them; Margot cannot Use', async () => {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-opp-')) });
  const server = createServer({ store, margotKey: 'k-123', now: () => new Date('2026-12-21T15:00:00Z') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const margot = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer k-123' }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    const brand = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal' })).body;
    const find = (n) => ({ source: 'web', sourceUrl: `https://example.com/call-${n}`, title: `Guests wanted ${n}`, brandId: brand.id, contact: { kind: 'form', value: 'https://example.com/apply' } });
    assert.equal((await call(base, 'POST', '/api/margot/opportunities', find(1))).status, 401);
    const filed = await margot('/api/margot/opportunities', find(1));
    assert.equal(filed.status, 201);
    await margot('/api/margot/opportunities', find(2));
    const open = (await call(base, 'GET', '/api/opportunities')).body;
    assert.equal(open.length, 2);
    const ideas = { requirements: ['Online, 30 minutes'], ideas: [{ format: 'talk', title: 'Learning in public' }] };
    const patch = (headers) => fetch(`${base}/api/margot/opportunities/${filed.body.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(ideas) });
    assert.equal((await patch({})).status, 401, 'only Margot\'s key can add her notes');
    const noted = await patch({ authorization: 'Bearer k-123' });
    assert.equal(noted.status, 200);
    assert.equal((await call(base, 'GET', '/api/opportunities')).body.find((o) => o.id === filed.body.id).ideas[0].title, 'Learning in public');
    assert.equal((await margot(`/api/opportunities/${filed.body.id}/use`, {})).status, 403);
    const used = await call(base, 'POST', `/api/opportunities/${filed.body.id}/use`);
    assert.equal(used.status, 201);
    assert.equal(used.body.pitch.status, 'idea');
    assert.equal((await call(base, 'POST', `/api/opportunities/${open[1].id}/dismiss`)).status, 200);
    assert.equal((await call(base, 'GET', '/api/opportunities')).body.length, 0);
    assert.equal((await call(base, 'GET', '/health')).body.counts.opportunities, 2);
  } finally { await new Promise((r) => server.close(r)); }
});

test('coverage API: add, list newest first, edit', async () => {
  await withServer(async (base) => {
    const brand = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal' })).body;
    const a = await call(base, 'POST', '/api/coverage', { brandId: brand.id, outlet: 'A', title: 'First', date: '2026-12-01', type: 'article' });
    assert.equal(a.status, 201);
    await call(base, 'POST', '/api/coverage', { brandId: brand.id, outlet: 'B', title: 'Second', date: '2026-12-10', type: 'podcast' });
    assert.deepEqual((await call(base, 'GET', '/api/coverage')).body.map((c) => c.title), ['Second', 'First']);
    assert.equal((await call(base, 'PATCH', `/api/coverage/${a.body.id}`, { title: 'First, fixed' })).body.title, 'First, fixed');
    assert.equal((await call(base, 'POST', '/api/coverage', { outlet: 'x' })).status, 400);
  });
});

test('crisis room API: open, log, statements with approval, Margot drafts only, close', async () => {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-crisis-')) });
  const server = createServer({ store, margotKey: 'k-9' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const margot = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer k-9' }, body: JSON.stringify(body ?? {}) })
    .then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    const c = (await call(base, 'POST', '/api/crises', { title: 'Bad week' })).body;
    assert.equal((await call(base, 'POST', '/api/crises', { title: 'Two' })).status, 409);
    assert.equal((await call(base, 'PATCH', `/api/crises/${c.id}`, { facts: 'F', steps: { pause: true } })).body.steps.pause, true);
    assert.equal((await call(base, 'POST', `/api/crises/${c.id}/log`, { kind: 'note', text: 'n' })).status, 200);
    const drafted = await margot('/api/margot/statements', { title: 'Holding', text: 'We are looking into it.' });
    assert.equal(drafted.status, 201);
    assert.equal(drafted.body.draftedBy, 'margot');
    assert.equal((await margot(`/api/statements/${drafted.body.id}/approve`)).status, 403);
    assert.equal((await call(base, 'POST', `/api/statements/${drafted.body.id}/use`, { crisisId: c.id })).status, 409);
    assert.equal((await call(base, 'POST', `/api/statements/${drafted.body.id}/approve`)).body.status, 'approved');
    assert.equal((await call(base, 'POST', `/api/statements/${drafted.body.id}/use`, { crisisId: c.id })).body.log.at(-1).kind, 'statement');
    const person = (await call(base, 'POST', '/api/tell-first', { name: 'Mom', how: 'call' })).body;
    assert.equal((await call(base, 'DELETE', `/api/tell-first/${person.id}`)).status, 200);
    assert.equal((await call(base, 'GET', '/api/today')).body.paused.title, 'Bad week');
    assert.equal((await call(base, 'POST', `/api/crises/${c.id}/close`, { review: 'r' })).body.status, 'closed');
    const view = (await call(base, 'GET', '/api/crisis')).body;
    assert.equal(view.open, null);
    assert.equal(view.closed.length, 1);
    assert.equal(view.statements.length, 1);
  } finally { await new Promise((r) => server.close(r)); }
});

test('GET /api/deck builds a deck for a live brand and refuses others', async () => {
  await withServer(async (base) => {
    const live = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' })).body;
    const soon = (await call(base, 'POST', '/api/brands', { name: 'My Hyperfix', kind: 'project', status: 'launching soon' })).body;
    const a = (await call(base, 'POST', '/api/angles', { brandId: live.id, title: 'A' })).body;
    const b = (await call(base, 'POST', '/api/angles', { brandId: live.id, title: 'B' })).body;
    const deck = await call(base, 'GET', `/api/deck?brand=${live.id}&angles=${b.id},${a.id}`);
    assert.equal(deck.status, 200);
    assert.deepEqual(deck.body.slides.find((s) => s.kind === 'angles').angles.map((x) => x.title), ['B', 'A']);
    assert.equal((await call(base, 'GET', `/api/deck?brand=${soon.id}`)).status, 409);
  });
});

test('GET and POST /api/chat talk to Margot through the server', async () => {
  const sent = [];
  const chat = {
    history: async () => ({ ready: true, messages: [] }),
    send: async (text) => { sent.push(text); return { messages: [{ from: 'you', text }, { from: 'margot', text: 'ok' }] }; },
  };
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store, chat });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/api/chat`)).json(), { ready: true, messages: [] });
    const res = await fetch(`${base}/api/chat`, { method: 'POST', body: JSON.stringify({ text: 'hi' }) });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).messages[1].text, 'ok');
    assert.deepEqual(sent, ['hi']);
  } finally { await new Promise((r) => server.close(r)); }
});

test('POST /api/chat passes the picked brand as context, and /api/chat/pitch makes a Margot draft', async () => {
  const seen = [];
  const history = [{ id: 'm9', from: 'margot', text: 'Dear Sam, here is an idea.', at: '2026-12-21T19:00:05.000Z' }];
  const chat = {
    history: async () => ({ ready: true, messages: history }),
    send: async (text, opts) => { seen.push(opts.context); return { messages: [] }; },
  };
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store, chat, margotKey: 'mk' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, headers = {}) => fetch(base + url, { method: 'POST', headers, body: JSON.stringify(body) });
  try {
    const brand = await (await post('/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' })).json();
    const contact = await (await post('/api/contacts', { name: 'Sam', email: 'sam@a.example', role: 'podcast host' })).json();
    await post('/api/chat', { text: 'hi', brandId: brand.id });
    assert.match(seen[0], /Bianca East \(personal, live\)/);
    const res = await post('/api/chat/pitch', { messageId: history[0].id, contactId: contact.id, brandId: brand.id, subject: 'Idea' });
    assert.equal(res.status, 201);
    const { pitch } = await res.json();
    assert.equal(pitch.draftedBy, 'margot');
    assert.equal(pitch.body, 'Dear Sam, here is an idea.');
    const approve = await post(`/api/pitches/${pitch.id}/approve`, {}, { authorization: 'Bearer mk' });
    assert.equal(approve.status, 403, 'her key still cannot approve it');
  } finally { await new Promise((r) => server.close(r)); }
});

test('GET /api/terms lists your research terms read-only', async () => {
  const terms = { list: async () => ({ available: true, terms: [{ id: 'term:X', name: 'X', about: 'y' }] }) };
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store, terms });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/api/terms`)).json(), { available: true, terms: [{ id: 'term:X', name: 'X', about: 'y' }] });
    assert.equal((await fetch(`${base}/api/terms`, { method: 'POST', body: '{}' })).status, 404);
  } finally { await new Promise((r) => server.close(r)); }
});

test('GET /api/overview returns the 15 components', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/overview`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).length, 15);
  });
});

test('strategy is read and saved per brand; Margot\'s key cannot save it', async () => {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store, margotKey: 'mk' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const brand = await (await fetch(`${base}/api/brands`, { method: 'POST', body: JSON.stringify({ name: 'Bianca East', kind: 'personal' }) })).json();
    assert.equal((await (await fetch(`${base}/api/strategy/${brand.id}`)).json()).positioning, '');
    const put = (headers) => fetch(`${base}/api/strategy/${brand.id}`, { method: 'PUT', headers, body: JSON.stringify({ positioning: 'P' }) });
    assert.equal((await put({ authorization: 'Bearer mk' })).status, 403);
    assert.equal((await put({})).status, 200);
    assert.equal((await (await fetch(`${base}/api/strategy/${brand.id}`)).json()).positioning, 'P');
  } finally { await new Promise((r) => server.close(r)); }
});

test('work: you add and edit; Margot can only add ideas', async () => {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-srv-')) });
  const server = createServer({ store, margotKey: 'mk' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const go = (method, url, body, headers = {}) => fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  try {
    const mine = await (await go('POST', '/api/work', { type: 'op-ed', title: 'Mine' })).json();
    assert.equal(mine.draftedBy, 'bianca');
    assert.equal((await go('POST', '/api/margot/work', { type: 'keynote', title: 'Hers' })).status, 401);
    const hers = await (await go('POST', '/api/margot/work', { type: 'keynote', title: 'Hers', status: 'done' }, { authorization: 'Bearer mk' })).json();
    assert.equal(hers.draftedBy, 'margot');
    assert.equal(hers.status, 'idea');
    assert.equal((await go('PATCH', `/api/work/${hers.id}`, { status: 'done' }, { authorization: 'Bearer mk' })).status, 403);
    assert.equal((await (await go('PATCH', `/api/work/${hers.id}`, { status: 'planning' })).json()).status, 'planning');
    assert.equal((await (await go('GET', '/api/work?part=thought')).json()).length, 2);
  } finally { await new Promise((r) => server.close(r)); }
});

test('mentions: you log and edit; Margot files with her key but cannot edit, mark seen, or change the watch list', async () => {
  await withKeyServer('k', async (base) => {
    const me = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' })).body;
    const mine = await call(base, 'POST', '/api/mentions', { url: 'https://example.com/a', title: 'Roundup', sentiment: 'positive', brandId: me.id });
    assert.equal(mine.status, 201);
    assert.equal((await call(base, 'POST', '/api/mentions', { url: 'http://example.com/b', title: 'x', sentiment: 'neutral' })).status, 400);
    assert.equal((await bearer(base, '/api/margot/mentions', 'wrong', { url: 'https://example.com/c', title: 'x', sentiment: 'neutral' })).status, 401);
    const hers = await bearer(base, '/api/margot/mentions', 'k', { url: 'https://example.com/c', title: 'Forum thread', sentiment: 'neutral', brandId: me.id });
    assert.equal(hers.status, 201);
    const hersBody = hers.body;
    assert.equal(hersBody.filedBy, 'margot');
    assert.equal((await bearer(base, `/api/mentions/${hersBody.id}`, 'k', { status: 'seen' }, 'PATCH')).status, 403);
    assert.equal((await call(base, 'PATCH', `/api/mentions/${hersBody.id}`, { status: 'seen', sentiment: 'negative' })).body.sentiment, 'negative');
    const list = await call(base, 'GET', `/api/mentions?brand=${me.id}`);
    assert.equal(list.body.mentions.length, 2);
    assert.equal(list.body.reputation.counts.negative, 1);
    assert.equal(list.body.reputation.checkDue, true);
    assert.equal((await bearer(base, '/api/mentions/watch', 'k', { names: ['x'] }, 'PUT')).status, 403);
    assert.deepEqual((await call(base, 'PUT', '/api/mentions/watch', { names: ['Bianca East'] })).body.names, ['Bianca East']);
    assert.deepEqual((await call(base, 'GET', '/api/mentions/watch')).body.names, ['Bianca East']);
    assert.equal((await bearer(base, '/api/mentions/check', 'k', { notes: 'x' })).status, 403);
    assert.equal((await call(base, 'POST', '/api/mentions/check', { notes: 'Fine' })).status, 201);
    assert.equal((await call(base, 'GET', '/api/mentions')).body.reputation.checkDue, false);
    const crises = await call(base, 'GET', '/api/crisis');
    assert.equal(crises.body.open ?? null, null);
  });
});

test('story bank: you add, list and pick stories for the deck; Margot\'s key cannot change them', async () => {
  await withKeyServer('k', async (base) => {
    const me = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' })).body;
    const s = await call(base, 'POST', '/api/stories', { title: 'Tea cookies', story: 'We made tea cookies.', brandId: me.id });
    assert.equal(s.status, 201);
    assert.equal((await call(base, 'POST', '/api/stories', { title: 'x' })).status, 400);
    assert.equal((await bearer(base, '/api/stories', 'k', { title: 'x', story: 'y' })).status, 403);
    assert.equal((await bearer(base, `/api/stories/${s.body.id}`, 'k', { inDeck: true }, 'PATCH')).status, 403);
    assert.equal((await call(base, 'PATCH', `/api/stories/${s.body.id}`, { inDeck: true })).body.inDeck, true);
    assert.deepEqual((await call(base, 'GET', `/api/stories?brand=${me.id}`)).body.map((x) => x.title), ['Tea cookies']);
    const deck = await call(base, 'GET', `/api/deck?brand=${me.id}`);
    assert.ok(deck.body.slides.some((x) => x.kind === 'stories'));
  });
});

test('events: you add, edit and follow up; Today lists follow-ups; Margot\'s key cannot change events', async () => {
  const store = createStore({ dir: await mkdtemp(path.join(tmpdir(), 'prd-ev-')) });
  const server = createServer({ store, margotKey: 'k', now: () => new Date('2026-12-21T15:00:00Z') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const e = await call(base, 'POST', '/api/events', { title: 'Meetup', date: '2026-12-10', role: 'attendee' });
    assert.equal(e.status, 201);
    assert.equal((await bearer(base, '/api/events', 'k', { title: 'x', date: '2027-01-01', role: 'host' })).status, 403);
    assert.equal((await bearer(base, `/api/events/${e.body.id}`, 'k', { status: 'cancelled' }, 'PATCH')).status, 403);
    const list = await call(base, 'GET', '/api/events');
    assert.deepEqual(list.body.map((x) => x.state), ['done']);
    assert.deepEqual((await call(base, 'GET', '/api/today')).body.eventFollowUps.map((x) => x.title), ['Meetup']);
    assert.equal((await call(base, 'POST', `/api/events/${e.body.id}/followed-up`)).status, 200);
    assert.deepEqual((await call(base, 'GET', '/api/today')).body.eventFollowUps, []);
    assert.equal((await call(base, 'PATCH', `/api/events/${e.body.id}`, { place: 'Brooklyn' })).body.place, 'Brooklyn');
  } finally { await new Promise((r) => server.close(r)); }
});

test('GET /api/insights returns the funnel, coverage, mentions, objectives and events', async () => {
  await withServer(async (base) => {
    const r = await call(base, 'GET', '/api/insights');
    assert.equal(r.status, 200);
    for (const k of ['funnel', 'coverageByBrand', 'coverageByType', 'mentionsByQuarter', 'objectives', 'events', 'empty']) assert.ok(k in r.body, k);
  });
});

test('seasons: you add, edit and remove windows; the feed is key-free and filters by date; Margot cannot write', async () => {
  await withKeyServer('k', async (base) => {
    const me = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal', status: 'live' })).body;
    const w = await call(base, 'POST', '/api/seasons', { name: 'ADHD Awareness Month', start: '2027-10-01', end: '2027-10-31', kind: 'awareness', brandIds: [me.id], sourceUrl: 'https://example.org/adhd' });
    assert.equal(w.status, 201);
    await call(base, 'POST', '/api/seasons', { name: 'NCW', start: '2027-03-15', end: '2027-03-21', kind: 'awareness' });
    assert.equal((await bearer(base, '/api/seasons', 'k', { name: 'x', start: '2027-01-01', kind: 'holiday' })).status, 403);
    assert.equal((await bearer(base, `/api/seasons/${w.body.id}`, 'k', { notes: 'x' }, 'PATCH')).status, 403);
    const feed = await call(base, 'GET', '/api/seasons?from=2027-10-01&to=2027-10-31');
    assert.deepEqual(feed.body.map((x) => x.name), ['ADHD Awareness Month']);
    const one = feed.body[0];
    for (const k of ['id', 'name', 'start', 'end', 'kind', 'brandIds', 'sourceUrl', 'pitchBy', 'prepBy']) assert.ok(k in one, k);
    assert.deepEqual(one.pitchBy, { print: '2027-05-01', podcast: '2027-08-06', online: '2027-09-10' });
    assert.equal((await call(base, 'GET', '/api/seasons?from=2027-13-01')).status, 400);
    assert.equal((await call(base, 'PATCH', `/api/seasons/${w.body.id}`, { notes: 'ADHD at work' })).body.notes, 'ADHD at work');
    assert.deepEqual((await call(base, 'GET', '/api/lead-times')).body, { printMonths: 5, podcastWeeks: 8, onlineWeeks: 3, postsWeeks: 2 });
    assert.equal((await bearer(base, '/api/lead-times', 'k', { printMonths: 3 }, 'PUT')).status, 403);
    assert.equal((await call(base, 'PUT', '/api/lead-times', { printMonths: 4 })).body.printMonths, 4);
    assert.equal((await bearer(base, `/api/seasons/${w.body.id}`, 'k', {}, 'DELETE')).status, 403);
    assert.equal((await call(base, 'DELETE', `/api/seasons/${w.body.id}`)).status, 200);
    assert.equal((await call(base, 'GET', '/api/seasons')).body.length, 1);
  });
});

test('seasons API: Margot suggests with her key, only Bianca accepts or dismisses', async () => {
  await withKeyServer('margot-secret', async (base) => {
    const brand = (await call(base, 'POST', '/api/brands', { name: 'Bianca East', kind: 'personal' })).body;
    const w = { name: 'NCW', start: '2027-03-15', kind: 'awareness', brandIds: [brand.id], sourceUrl: 'https://example.org/ncw' };
    assert.equal((await bearer(base, '/api/margot/seasons', null, w)).status, 401);
    const filed = await bearer(base, '/api/margot/seasons', 'margot-secret', w);
    assert.equal(filed.status, 201);
    assert.equal(filed.body.status, 'suggested');
    assert.equal((await call(base, 'GET', '/api/seasons')).body.length, 0);
    assert.equal((await call(base, 'GET', '/api/seasons?status=suggested')).body.length, 1);
    assert.equal((await bearer(base, `/api/seasons/${filed.body.id}/accept`, 'margot-secret')).status, 403);
    assert.equal((await bearer(base, `/api/margot/seasons/${filed.body.id}/ideas`, 'margot-secret', { ideas: ['x'] }, 'PUT')).status, 409);
    assert.equal((await call(base, 'POST', `/api/seasons/${filed.body.id}/accept`)).status, 200);
    assert.equal((await bearer(base, `/api/margot/seasons/${filed.body.id}/ideas`, 'margot-secret', { ideas: ['A talk'] }, 'PUT')).body.margotIdeas[0], 'A talk');
    const look = await call(base, 'GET', '/api/margot/look-ahead');
    assert.equal(look.body.due, true);
    assert.equal((await bearer(base, '/api/margot/look-ahead/done', 'margot-secret')).status, 200);
    assert.equal((await call(base, 'GET', '/api/margot/look-ahead')).body.due, false);
    assert.equal((await call(base, 'GET', '/api/seasons?status=bogus')).status, 400);
  });
});
