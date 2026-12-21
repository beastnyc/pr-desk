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
    assert.deepEqual(await res.json(), { ok: true, counts: { contacts: 0, angles: 0, pitches: 0, coverage: 0 } });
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

test('home page has a Contacts screen', async () => {
  await withServer(async (base) => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /id="contacts"/);
    assert.match(html, /id="contact-form"/);
    const js = await fetch(`${base}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
  });
});
