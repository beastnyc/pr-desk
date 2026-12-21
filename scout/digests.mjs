// PR request digests that arrive by email (HARO, Source of Sources, SourceBottle, Help a B2B Writer).
// Formats differ and change, so this splits loosely and keeps the words; Margot judges the rest.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const LINK = /https:\/\/[^\s<>()"]+/g;
const SEPARATOR = /^\s*([-=_*~]\s*){3,}\s*$/m;
const FIELD = /^\s*(?:\d+\)\s*)?(summary|title|headline|name|journalist|media outlet|outlet|publication|category|email|e-mail|deadline|query|request|requirements)\s*:\s*(.*)$/i;
export const PAID = /\b(sponsored|pay(?:ment)? to be (?:featured|included)|fee to (?:be )?(?:featured|included)|paid (?:placement|feature|inclusion)|placement fee)|(?:fee|cost|charge)[^.\n]{0,20}\$\d+|\$\d+[^.\n]{0,20}(?:fee|to (?:be )?(?:featured|included|listed))/i;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const pad = (n) => String(n).padStart(2, '0');

export function readDeadline(words, year) {
  const t = words.toLowerCase();
  let m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) return `${m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : year}-${pad(m[1])}-${pad(m[2])}`;
  const month = MONTHS.findIndex((name) => new RegExp(`\\b${name.slice(0, 3)}`).test(t));
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:am|pm|:))/);
  if (month >= 0 && m) return `${year}-${pad(month + 1)}-${pad(m[1])}`;
  return null;
}

function parseBlock(block, year) {
  const fields = {};
  let current = null;
  const free = [];
  for (const line of block.split('\n')) {
    const f = line.match(FIELD);
    if (f) {
      current = f[1].toLowerCase();
      fields[current] = f[2].trim();
    } else if (current && ['query', 'request', 'requirements'].includes(current)) {
      fields[current] = `${fields[current]}\n${line}`.trim();
    } else if (line.trim()) {
      free.push(line.trim());
    }
  }
  const title = fields.summary ?? fields.title ?? fields.headline ?? '';
  const body = [fields.query ?? fields.request, fields.requirements].filter(Boolean).join('\n');
  if (!title && !body) return null;
  const routes = [];
  const add = (kind, value) => { if (!routes.some((r) => r.value === value)) routes.push({ kind, value }); };
  for (const e of [fields.email ?? fields['e-mail'] ?? '', block].join('\n').match(EMAIL) ?? []) add('email', e);
  for (const l of block.match(LINK) ?? []) add('link', l.replace(/[.,;]$/, ''));
  const deadlineText = fields.deadline ?? '';
  const text = [body || free.join('\n')].join('\n').trim();
  return {
    title,
    requester: fields.name ?? fields.journalist ?? '',
    outlet: fields['media outlet'] ?? fields.outlet ?? fields.publication ?? '',
    text,
    deadline: deadlineText ? readDeadline(deadlineText, year) : null,
    deadlineText,
    routes,
    looksPaid: PAID.test(block),
  };
}

export function splitDigest(content, { year = new Date().getFullYear() } = {}) {
  const blocks = content.replace(/\r\n/g, '\n').split(SEPARATOR).filter((b) => b && !/^\s*([-=_*~]\s*)*$/.test(b));
  return blocks
    .map((b) => b.split('\n').filter((line) => !/^\s*unsubscribe\b/i.test(line)).join('\n'))
    .map((b) => parseBlock(b, year))
    .filter(Boolean);
}

export function fromMessages(messages, { year } = {}) {
  return messages.flatMap((m) => splitDigest(m.content, { year: year ?? new Date(m.received).getFullYear() })
    .map((r, i) => ({ source: 'email', sourceRef: `email:${m.messageId}#${i + 1}`, digest: m.subject, from: m.sender, received: m.received, ...r })));
}

// Apple Mail on the Mini: every message in the mailbox (any account) received since the last run.
const JXA = `
function run(argv) {
  const [name, sinceIso] = argv;
  const since = new Date(sinceIso);
  const Mail = Application('Mail');
  const boxes = [];
  try { boxes.push(Mail.mailboxes.byName(name)); } catch (e) {}
  for (const a of Mail.accounts()) { try { boxes.push(a.mailboxes.byName(name)); } catch (e) {} }
  const out = [];
  let found = false;
  for (const mb of boxes) {
    let msgs;
    try { msgs = mb.messages.whose({ dateReceived: { _greaterThan: since } })(); found = true; } catch (e) { continue; }
    for (const m of msgs) out.push({ messageId: m.messageId(), subject: m.subject(), sender: m.sender(), received: m.dateReceived().toISOString(), content: m.content() });
  }
  if (!found) throw new Error('No Mail mailbox named ' + name);
  return JSON.stringify(out);
}`;

export async function readMailbox({ mailbox, since }) {
  const { stdout } = await promisify(execFile)('osascript', ['-l', 'JavaScript', '-e', JXA, mailbox, since.toISOString()], { maxBuffer: 20 * 1024 * 1024 });
  return JSON.parse(stdout);
}
