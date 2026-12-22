import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { addContact, editContact, pitchWarnings, contactGroup } from './contacts.js';
import { InputError } from './errors.js';
import { addAngle, editAngle } from './angles.js';
import { addBrand, editBrand } from './brands.js';
import { markFollowedUp, todayOf } from './today.js';
import { addCoverage, editCoverage, listCoverage } from './coverage.js';
import { deckOf } from './deck.js';
import {
  addMargotStatement, addStatement, addTellFirst, approveStatement, closeCrisis, crisisView, editStatement,
  logEntry, openCrisis, removeTellFirst, updateCrisis, useStatement,
} from './crisis.js';
import { addOpportunity, dismissOpportunity, noteOpportunity, openOpportunities, useOpportunity } from './opportunities.js';
import { addMargotDraft, addPitch, approvePitch, boardOf, editPitch, setStatus, undoStatus } from './pitches.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createChat } from './chat.js';
import { chatContext, pitchFromChat } from './chat-context.js';
import { createTerms } from './terms.js';
import { overviewOf } from './overview.js';
import { saveStrategy, strategyOf } from './strategy.js';
import { addWork, editWork, listWork } from './work.js';
import { addStory, editStory, listStories } from './stories.js';
import { insightsOf } from './insights.js';
import { SEASON_STATUSES, acceptSeason, addSeason, dismissSeason, editSeason, leadTimesOf, listSeasons, lookAheadOf, markLookedAhead, removeSeason, saveLeadTimes, setMargotIdeas } from './seasons.js';
import { isDay } from './dates.js';
import { addEvent, editEvent, listEvents, markEventFollowedUp } from './events.js';
import { addMention, editMention, listMentions, reputationOf, saveReputationCheck, saveWatch, watchOf } from './mentions.js';

const PUBLIC = new URL('./public/', import.meta.url);
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};
const DEFAULT_DATA = fileURLToPath(new URL('./data/', import.meta.url));

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new InputError(400, 'Body is not valid JSON'); }
}

function keyMatches(given, expected) {
  if (!expected || !given) return false;
  const h = (v) => createHash('sha256').update(String(v)).digest();
  return timingSafeEqual(h(given), h(expected));
}
const bearerOf = (req) => (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export function createServer({
  store = createStore({ dir: DEFAULT_DATA }),
  now = () => new Date(),
  margotKey = process.env.PR_DESK_MARGOT_KEY ?? '',
  chat = createChat({
    dir: DEFAULT_DATA,
    url: process.env.MARGOT_CHAT_URL || undefined,
    token: process.env.MARGOT_GATEWAY_TOKEN ?? '',
    agent: process.env.MARGOT_AGENT || undefined,
  }),
  terms = createTerms({
    file: process.env.TERMS_STUDIO_FILE || undefined,
    includeVoice: process.env.TERMS_STUDIO_VOICE === '1',
  }),
} = {}) {
  // One write at a time, so two quick taps can't overwrite each other.
  let queue = Promise.resolve();
  const mutate = (fn) => {
    const run = queue.then(async () => {
      const data = await store.load();
      const result = fn(data);
      await store.save(data);
      return result;
    });
    queue = run.catch(() => {});
    return run;
  };

  async function api(req, res, pathname, searchParams) {
    if (pathname === '/api/brands') {
      if (req.method === 'GET') {
        const { brands } = await store.load();
        // personal brand first, then by name
        return send(res, 200, brands.toSorted((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'personal' ? -1 : 1)));
      }
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addBrand(data, body, { now })));
      }
    }
    const brand = pathname.match(/^\/api\/brands\/([\w-]+)$/);
    if (brand && req.method === 'PATCH') {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editBrand(data, brand[1], body, { now })));
    }
    if (pathname === '/api/angles') {
      if (req.method === 'GET') return send(res, 200, (await store.load()).angles);
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addAngle(data, body, { now })));
      }
    }
    const angle = pathname.match(/^\/api\/angles\/([\w-]+)$/);
    if (angle && req.method === 'PATCH') {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editAngle(data, angle[1], body, { now })));
    }
    if (pathname === '/api/pitches' && req.method === 'POST') {
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addPitch(data, body, { now })));
    }
    if (pathname === '/api/margot/pitches' && req.method === 'POST') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addMargotDraft(data, body, { now })));
    }
    const localDay = () => now().toLocaleDateString('en-CA');
    if (pathname === '/api/margot/opportunities' && req.method === 'POST') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addOpportunity(data, body, { now, today: localDay() })));
    }
    const noteFind = pathname.match(/^\/api\/margot\/opportunities\/([\w-]+)$/);
    if (noteFind && req.method === 'PATCH') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => noteOpportunity(data, noteFind[1], body, { now })));
    }
    if (pathname === '/api/opportunities' && req.method === 'GET') {
      return send(res, 200, openOpportunities(await store.load(), { today: localDay(), brandId: searchParams.get('brand') || undefined }));
    }
    const opp = pathname.match(/^\/api\/opportunities\/([\w-]+)\/(use|dismiss)$/);
    if (opp && req.method === 'POST') {
      // Deciding is yours: Margot finds, you choose.
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot decide on her own finds');
      if (opp[2] === 'use') return send(res, 201, await mutate((data) => useOpportunity(data, opp[1], { now })));
      return send(res, 200, await mutate((data) => dismissOpportunity(data, opp[1], { now })));
    }
    if (pathname === '/api/deck' && req.method === 'GET') {
      const angleIds = (searchParams.get('angles') ?? '').split(',').filter(Boolean);
      return send(res, 200, deckOf(await store.load(), searchParams.get('brand') ?? '', { angleIds }));
    }
    // Crisis room
    if (pathname === '/api/crisis' && req.method === 'GET') return send(res, 200, crisisView(await store.load()));
    if (pathname === '/api/crises' && req.method === 'POST') {
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => openCrisis(data, body, { now })));
    }
    const crisis = pathname.match(/^\/api\/crises\/([\w-]+)(?:\/(log|close))?$/);
    if (crisis && req.method === 'PATCH' && !crisis[2]) {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => updateCrisis(data, crisis[1], body, { now })));
    }
    if (crisis && req.method === 'POST' && crisis[2]) {
      const body = await readJson(req);
      const fn = crisis[2] === 'log' ? logEntry : closeCrisis;
      return send(res, 200, await mutate((data) => fn(data, crisis[1], body, { now })));
    }
    if (pathname === '/api/statements' && req.method === 'POST') {
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addStatement(data, body, { now })));
    }
    if (pathname === '/api/margot/statements' && req.method === 'POST') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addMargotStatement(data, body, { now })));
    }
    const stmt = pathname.match(/^\/api\/statements\/([\w-]+)(?:\/(approve|use))?$/);
    if (stmt && req.method === 'PATCH' && !stmt[2]) {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editStatement(data, stmt[1], body, { now })));
    }
    if (stmt && req.method === 'POST' && stmt[2] === 'approve') {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot approve statements');
      return send(res, 200, await mutate((data) => approveStatement(data, stmt[1], { now })));
    }
    if (stmt && req.method === 'POST' && stmt[2] === 'use') {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot use statements');
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => useStatement(data, stmt[1], body, { now })));
    }
    if (pathname === '/api/tell-first' && req.method === 'POST') {
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addTellFirst(data, body, { now })));
    }
    const tell = pathname.match(/^\/api\/tell-first\/([\w-]+)$/);
    if (tell && req.method === 'DELETE') return send(res, 200, await mutate((data) => removeTellFirst(data, tell[1])));
    if (pathname === '/api/coverage') {
      if (req.method === 'GET') return send(res, 200, listCoverage(await store.load(), { brandId: searchParams.get('brand') || undefined }));
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addCoverage(data, body, { now })));
      }
    }
    const cov = pathname.match(/^\/api\/coverage\/([\w-]+)$/);
    if (cov && req.method === 'PATCH') {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editCoverage(data, cov[1], body, { now })));
    }
    if (pathname === '/api/board' && req.method === 'GET') {
      return send(res, 200, boardOf(await store.load(), { brandId: searchParams.get('brand') || undefined }));
    }
    if (pathname === '/api/today' && req.method === 'GET') {
      // "Today" is the Mini's own calendar date (its local time zone).
      const today = now().toLocaleDateString('en-CA');
      return send(res, 200, todayOf(await store.load(), { today, brandId: searchParams.get('brand') || undefined }));
    }
    const pitch = pathname.match(/^\/api\/pitches\/([\w-]+)(?:\/(status|undo|approve|followed-up))?$/);
    if (pitch && req.method === 'POST' && pitch[2] === 'followed-up') {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => markFollowedUp(data, pitch[1], body, { now })));
    }
    if (pitch && req.method === 'PATCH' && !pitch[2]) {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editPitch(data, pitch[1], body, { now })));
    }
    if (pitch && req.method === 'POST' && pitch[2] === 'status') {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => setStatus(data, pitch[1], body, { now })));
    }
    if (pitch && req.method === 'POST' && pitch[2] === 'approve') {
      // Approval is yours alone: a request carrying Margot's key is refused.
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot approve pitches');
      return send(res, 200, await mutate((data) => approvePitch(data, pitch[1], { now })));
    }
    if (pitch && req.method === 'POST' && pitch[2] === 'undo') {
      return send(res, 200, await mutate((data) => undoStatus(data, pitch[1], { now })));
    }
    if (pathname === '/api/overview' && req.method === 'GET') {
      const today = now().toLocaleDateString('en-CA');
      const termsCount = (await terms.list()).terms.length;
      return send(res, 200, overviewOf(await store.load(), { today, brandId: searchParams.get('brand') || undefined, termsCount }));
    }
    if (pathname === '/api/work') {
      if (req.method === 'GET') return send(res, 200, listWork(await store.load(), { part: searchParams.get('part') || undefined, brandId: searchParams.get('brand') || undefined }));
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addWork(data, body, { now })));
      }
    }
    if (pathname === '/api/margot/work' && req.method === 'POST') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => addWork(data, body, { now, by: 'margot' })));
    }
    const workItem = pathname.match(/^\/api\/work\/([\w-]+)$/);
    if (workItem && req.method === 'PATCH') {
      // Status and edits are yours; Margot adds ideas only.
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change work items');
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editWork(data, workItem[1], body, { now })));
    }
    if (pathname === '/api/seasons') {
      if (req.method === 'GET') {
        // Key-free and read-only: Publishing Desk reads this from the Mini itself.
        const range = {};
        for (const k of ['from', 'to']) {
          const v = searchParams.get(k);
          if (v && !isDay(v)) throw new InputError(400, `${k} must be YYYY-MM-DD`);
          if (v) range[k] = v;
        }
        // Publishing Desk reads accepted windows only; ?status=suggested lists Margot's suggestions.
        const status = searchParams.get('status') || 'accepted';
        if (!SEASON_STATUSES.includes(status)) throw new InputError(400, `status must be one of: ${SEASON_STATUSES.join(', ')}`);
        return send(res, 200, listSeasons(await store.load(), { ...range, status, brandId: searchParams.get('brand') || undefined }));
      }
      if (req.method === 'POST') {
        if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot suggests windows; she cannot add them');
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addSeason(data, body, { now })));
      }
    }
    const seasonDecision = pathname.match(/^\/api\/seasons\/([\w-]+)\/(accept|dismiss)$/);
    if (seasonDecision && req.method === 'POST') {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Accepting a window is yours to do');
      const decide = seasonDecision[2] === 'accept' ? acceptSeason : dismissSeason;
      return send(res, 200, await mutate((data) => decide(data, seasonDecision[1], { now })));
    }
    if (pathname === '/api/margot/look-ahead' && req.method === 'GET') {
      return send(res, 200, lookAheadOf(await store.load(), { today: now().toLocaleDateString('en-CA') }));
    }
    if (pathname.startsWith('/api/margot/seasons') || pathname === '/api/margot/look-ahead/done') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      if (pathname === '/api/margot/look-ahead/done' && req.method === 'POST') {
        return send(res, 200, await mutate((data) => markLookedAhead(data, now().toLocaleDateString('en-CA'))));
      }
      if (pathname === '/api/margot/seasons' && req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addSeason(data, body, { now, by: 'margot' })));
      }
      const ideas = pathname.match(/^\/api\/margot\/seasons\/([\w-]+)\/ideas$/);
      if (ideas && req.method === 'PUT') {
        const body = await readJson(req);
        return send(res, 200, await mutate((data) => setMargotIdeas(data, ideas[1], body.ideas, { now })));
      }
    }
    const seasonItem = pathname.match(/^\/api\/seasons\/([\w-]+)$/);
    if (seasonItem && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change windows');
      if (req.method === 'DELETE') return send(res, 200, await mutate((data) => removeSeason(data, seasonItem[1])));
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editSeason(data, seasonItem[1], body, { now })));
    }
    if (pathname === '/api/lead-times') {
      if (req.method === 'GET') return send(res, 200, leadTimesOf(await store.load()));
      if (req.method === 'PUT') {
        if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Lead times are yours to set');
        const body = await readJson(req);
        return send(res, 200, await mutate((data) => saveLeadTimes(data, body)));
      }
    }
    if (pathname === '/api/insights' && req.method === 'GET') {
      const today = now().toLocaleDateString('en-CA');
      return send(res, 200, insightsOf(await store.load(), { today, brandId: searchParams.get('brand') || undefined }));
    }
    if (pathname === '/api/events') {
      if (req.method === 'GET') {
        const today = now().toLocaleDateString('en-CA');
        return send(res, 200, listEvents(await store.load(), { today, brandId: searchParams.get('brand') || undefined }));
      }
      if (req.method === 'POST') {
        if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot add events; her speaking finds can become events when you choose');
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addEvent(data, body, { now })));
      }
    }
    const eventItem = pathname.match(/^\/api\/events\/([\w-]+)(\/followed-up)?$/);
    if (eventItem && (req.method === 'PATCH' || (req.method === 'POST' && eventItem[2]))) {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change events');
      if (eventItem[2]) return send(res, 200, await mutate((data) => markEventFollowedUp(data, eventItem[1], { now })));
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editEvent(data, eventItem[1], body, { now })));
    }
    if (pathname === '/api/stories') {
      if (req.method === 'GET') return send(res, 200, listStories(await store.load(), { brandId: searchParams.get('brand') || undefined }));
      if (req.method === 'POST') {
        // Your stories are in your words: Margot can suggest them in chat, not write them here.
        if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot add to your story bank');
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addStory(data, body, { now })));
      }
    }
    const storyItem = pathname.match(/^\/api\/stories\/([\w-]+)$/);
    if (storyItem && req.method === 'PATCH') {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change your stories');
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editStory(data, storyItem[1], body, { now })));
    }
    if (pathname === '/api/mentions') {
      if (req.method === 'GET') {
        const data = await store.load();
        const brandId = searchParams.get('brand') || undefined;
        const today = now().toLocaleDateString('en-CA');
        return send(res, 200, { mentions: listMentions(data, { brandId }), reputation: reputationOf(data, { today, brandId }) });
      }
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addMention(data, body, { now })));
      }
    }
    if (pathname === '/api/margot/mentions') {
      if (!margotKey) throw new InputError(503, 'Margot key is not set on this server');
      if (!keyMatches(bearerOf(req), margotKey)) throw new InputError(401, 'Wrong or missing Margot key');
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addMention(data, body, { now, by: 'margot' })));
      }
    }
    if (pathname === '/api/mentions/watch') {
      if (req.method === 'GET') return send(res, 200, watchOf(await store.load()));
      if (req.method === 'PUT') {
        // The names Margot searches are yours to pick.
        if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change which names she searches');
        const body = await readJson(req);
        return send(res, 200, await mutate((data) => saveWatch(data, body)));
      }
    }
    if (pathname === '/api/mentions/check' && req.method === 'POST') {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'The reputation check is yours');
      const body = await readJson(req);
      return send(res, 201, await mutate((data) => saveReputationCheck(data, body, { now })));
    }
    const mention = pathname.match(/^\/api\/mentions\/([\w-]+)$/);
    if (mention && req.method === 'PATCH') {
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change mentions');
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editMention(data, mention[1], body, { now })));
    }
    const strat = pathname.match(/^\/api\/strategy\/([\w-]+)$/);
    if (strat && req.method === 'GET') return send(res, 200, strategyOf(await store.load(), strat[1]));
    if (strat && req.method === 'PUT') {
      // The strategy is yours: Margot suggests in chat, she doesn't write it.
      if (keyMatches(bearerOf(req), margotKey)) throw new InputError(403, 'Margot cannot change your strategy');
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => saveStrategy(data, strat[1], body, { now })));
    }
    if (pathname === '/api/terms' && req.method === 'GET') return send(res, 200, await terms.list());
    if (pathname === '/api/chat') {
      if (req.method === 'GET') return send(res, 200, await chat.history());
      if (req.method === 'POST') {
        const body = await readJson(req);
        const today = now().toLocaleDateString('en-CA');
        const context = chatContext(await store.load(), { brandId: body.brandId || undefined, today, terms: (await terms.list()).terms });
        return send(res, 200, await chat.send(body.text, { context }));
      }
    }
    if (pathname === '/api/chat/pitch' && req.method === 'POST') {
      const body = await readJson(req);
      const { messages } = await chat.history();
      return send(res, 201, await mutate((data) => pitchFromChat(data, messages, body, { now })));
    }
    if (pathname === '/api/contacts') {
      if (req.method === 'GET') {
        const { contacts } = await store.load();
        return send(res, 200, contacts.toSorted((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })).map((c) => ({ ...c, group: contactGroup(c.role) })));
      }
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 201, await mutate((data) => addContact(data, body, { now })));
      }
    }
    const one = pathname.match(/^\/api\/contacts\/([\w-]+)$/);
    if (one && req.method === 'PATCH') {
      const body = await readJson(req);
      return send(res, 200, await mutate((data) => editContact(data, one[1], body, { now })));
    }
    const warn = pathname.match(/^\/api\/contacts\/([\w-]+)\/warnings$/);
    if (warn && req.method === 'GET') {
      return send(res, 200, pitchWarnings(await store.load(), warn[1], now()));
    }
    send(res, 404, { error: 'Not found' });
  }

  async function health(res) {
    const data = await store.load();
    const counts = Object.fromEntries(
      ['brands', 'contacts', 'angles', 'pitches', 'coverage', 'opportunities'].map((k) => [k, data[k].length]),
    );
    send(res, 200, { ok: true, counts });
  }

  return http.createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && pathname === '/health') return await health(res);
      if (pathname.startsWith('/api/')) return await api(req, res, pathname, searchParams);
      const file = req.method === 'GET' && STATIC[pathname];
      if (file) {
        res.writeHead(200, { 'content-type': file[1] });
        return res.end(await readFile(new URL(file[0], PUBLIC)));
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      if (err instanceof InputError) return send(res, err.status, { error: err.message });
      console.error(err);
      send(res, 500, { error: 'Something went wrong on the server' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 5195;
  const host = process.env.HOST || '127.0.0.1';
  createServer().listen(port, host, () => {
    console.log(`PR Desk on http://${host}:${port}/`);
  });
}
