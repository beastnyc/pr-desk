import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { InputError } from './errors.js';

// Talking to Margot from inside PR Desk. Messages go to the OpenClaw gateway on this
// Mini (its OpenAI-style /v1/chat/completions endpoint) as her own agent. The gateway
// token stays on the server; the browser only ever talks to PR Desk.
export const SYSTEM_RULES = [
  'You are Margot, talking with Bianca inside PR Desk, her public relations app.',
  'You can talk, suggest, and draft pitches, opportunity finds and holding statements.',
  'Anything you draft is saved through your own PR Desk key and labelled as yours.',
  'You never approve anything, never send anything, and never mark a pitch Ready. Bianca does those herself.',
  'Never invent contact details: only use an address or link you can point to.',
].join(' ');

const MAX_LEN = 4000;

export function createChat({
  dir,
  url = 'http://127.0.0.1:18789/v1/chat/completions',
  token = '',
  agent = 'strategist',
  fetch = globalThis.fetch,
  now = () => new Date(),
  keep = 200,
  timeoutMs = 120_000,
  newId = randomUUID,
} = {}) {
  const file = path.join(dir, 'chat.json');

  async function read() {
    try { return JSON.parse(await fs.readFile(file, 'utf8')).messages ?? []; } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  async function write(messages) {
    await fs.mkdir(dir, { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ messages }, null, 2) + '\n');
    await fs.rename(temp, file);
  }

  async function history() {
    return { ready: Boolean(token), messages: await read() };
  }

  async function ask(text, system) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        // Same "user" every time: the gateway keeps one ongoing conversation for PR Desk.
        body: JSON.stringify({ model: `openclaw/${agent}`, user: 'pr-desk', messages: [{ role: 'system', content: system }, { role: 'user', content: text }] }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new InputError(503, "Margot isn't answering right now. Your message wasn't sent; try again in a minute.");
    }
    const body = await res.json().catch(() => ({}));
    const reply = body?.choices?.[0]?.message?.content;
    if (!res.ok || typeof reply !== 'string' || !reply.trim()) {
      throw new InputError(503, "Margot isn't answering right now. Your message wasn't sent; try again in a minute.");
    }
    return reply.trim();
  }

  // One message at a time, so replies are saved in the order they were asked.
  let queue = Promise.resolve();
  function send(raw, { context = '' } = {}) {
    const run = queue.then(async () => {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (!text) throw new InputError(400, 'Write a message first');
      if (text.length > MAX_LEN) throw new InputError(400, `Keep a message under ${MAX_LEN} characters`);
      if (!token) throw new InputError(503, 'Margot chat is not set up on this computer yet (no gateway token).');
      const system = context ? `${SYSTEM_RULES}\n\n${context}` : SYSTEM_RULES;
      const reply = await ask(text, system);
      const at = now().toISOString();
      const added = [{ id: newId(), from: 'you', text, at }, { id: newId(), from: 'margot', text: reply, at: now().toISOString() }];
      await write([...(await read()), ...added].slice(-keep));
      return { messages: added };
    });
    queue = run.catch(() => {});
    return run;
  }

  return { history, send, file };
}
