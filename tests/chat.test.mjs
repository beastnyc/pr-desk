import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createChat, SYSTEM_RULES } from '../chat.js';

const fixed = () => new Date('2026-12-21T19:30:00Z');
function fakeMargot(reply = 'Hi Bianca.') {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply } }] }), { status: 200 });
  };
  return { calls, fetch };
}
const dir = () => mkdtemp(path.join(tmpdir(), 'prd-chat-'));

test('a message goes to Margot on the gateway, and both sides are saved', async () => {
  const d = await dir();
  const m = fakeMargot('Try the IndieWeb podcast.');
  const chat = createChat({ dir: d, url: 'http://127.0.0.1:18789/v1/chat/completions', token: 'gw', agent: 'strategist', fetch: m.fetch, now: fixed });
  const out = await chat.send('Any podcasts for me?');
  assert.deepEqual(out.messages.map((x) => [x.from, x.text]), [['you', 'Any podcasts for me?'], ['margot', 'Try the IndieWeb podcast.']]);
  const call = m.calls[0];
  assert.ok(out.messages[0].id && out.messages[1].id && out.messages[0].id !== out.messages[1].id, 'each message has its own id');
  assert.equal(call.url, 'http://127.0.0.1:18789/v1/chat/completions');
  assert.equal(call.init.headers.authorization, 'Bearer gw');
  assert.equal(call.body.model, 'openclaw/strategist');
  assert.equal(call.body.user, 'pr-desk', 'same user every time, so Margot keeps one conversation');
  assert.equal(call.body.messages.at(-1).content, 'Any podcasts for me?');
  assert.equal(call.body.messages[0].role, 'system');
  const saved = JSON.parse(await readFile(path.join(d, 'chat.json'), 'utf8'));
  assert.equal(saved.messages.length, 2);
  assert.equal((await chat.history()).messages.length, 2);
});

test('the rules tell Margot she drafts and suggests but never approves or sends', () => {
  assert.match(SYSTEM_RULES, /never approve/i);
  assert.match(SYSTEM_RULES, /never send/i);
  assert.match(SYSTEM_RULES, /Ready/);
});

test('when Margot does not answer, nothing is saved and the error says so', async () => {
  const d = await dir();
  const chat = createChat({ dir: d, token: 'gw', fetch: async () => { throw new Error('ECONNREFUSED'); }, now: fixed });
  await assert.rejects(chat.send('hello'), (e) => e.status === 503 && /Margot isn't answering/.test(e.message));
  assert.equal((await chat.history()).messages.length, 0);
  const bad = createChat({ dir: d, token: 'gw', fetch: async () => new Response('{}', { status: 500 }), now: fixed });
  await assert.rejects(bad.send('hello'), (e) => e.status === 503);
});

test('without a gateway token the chat says it is not set up, and history says not ready', async () => {
  const chat = createChat({ dir: await dir(), token: '', fetch: fakeMargot().fetch, now: fixed });
  assert.equal((await chat.history()).ready, false);
  await assert.rejects(chat.send('hello'), (e) => e.status === 503 && /not set up/.test(e.message));
});

test('empty or very long messages are refused', async () => {
  const chat = createChat({ dir: await dir(), token: 'gw', fetch: fakeMargot().fetch, now: fixed });
  await assert.rejects(chat.send('   '), (e) => e.status === 400);
  await assert.rejects(chat.send('x'.repeat(4001)), (e) => e.status === 400);
});

test('history keeps only the newest 200 messages', async () => {
  const chat = createChat({ dir: await dir(), token: 'gw', fetch: fakeMargot().fetch, now: fixed, keep: 4 });
  for (const t of ['1', '2', '3']) await chat.send(t);
  const { messages } = await chat.history();
  assert.deepEqual(messages.map((x) => x.text), ['2', 'Hi Bianca.', '3', 'Hi Bianca.']);
});
