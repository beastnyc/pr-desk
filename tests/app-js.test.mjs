import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const count = (re) => (src.match(re) ?? []).length;

// Guards against a handler being wired up inside another handler, which made every
// later save run twice (found 2026-12-21: adding a contact re-registered the pitch form).
test('each form and control is wired up exactly once, at the top level', () => {
  for (const id of ['contact-form', 'pitch-form', 'angle-form', 'brand-form', 'brand-switch', 'coverage-form', 'crisis-start-form', 'crisis-facts-form', 'crisis-log-form', 'crisis-close-form', 'statement-form', 'tell-form', 'chat-form', 'terms-search', 'strategy-form', 'work-form', 'mention-form', 'watch-form', 'check-form', 'story-form', 'event-form', 'season-form', 'lead-form']) {
    const re = new RegExp(`^\\$\\('${id}'\\)(?:\\.elements\\.\\w+)?\\.addEventListener\\(`, 'gm');
    const all = new RegExp(`\\$\\('${id}'\\)(?:\\.elements\\.\\w+)?\\.addEventListener\\(`, 'g');
    assert.equal(count(all), count(re), `${id}: a listener is registered somewhere other than the top level`);
  }
  assert.equal(count(/^\$\('contact-form'\)\.addEventListener\('submit'/gm), 1);
  assert.equal(count(/^\$\('pitch-form'\)\.addEventListener\('submit'/gm), 1);
  assert.equal(count(/^\$\('angle-form'\)\.addEventListener\('submit'/gm), 1);
  assert.equal(count(/^\$\('brand-form'\)\.addEventListener\('submit'/gm), 1);
});

test('functions are declared once and load() runs once at start-up', () => {
  for (const name of ['showView', 'load', 'loadBoard']) {
    assert.equal(count(new RegExp(`^(?:async )?function ${name}\\(`, 'gm')), 1, name);
  }
  assert.equal(count(/^load\(\);$/gm), 1);
});

test('saving a contact reloads the lists', () => {
  const handler = src.slice(src.indexOf("$('contact-form').addEventListener"));
  const body = handler.slice(0, handler.indexOf('\n});') + 4);
  assert.match(body, /await load\(\);/);
  assert.doesNotMatch(body, /addEventListener\(.*\n[\s\S]*addEventListener\(/);
});

test('draft cards offer Approve, and Margot drafts are labelled', () => {
  assert.match(src, /\/approve`/);
  assert.match(src, /Drafted by Margot/);
});

test('idea, draft and ready cards have an Edit text form that saves with PATCH', () => {
  assert.match(src, /const EDITABLE_STATUSES = \['idea', 'draft', 'ready'\];/);
  assert.match(src, /textContent: 'Edit text'/);
  assert.match(src, /api\('PATCH', `\/api\/pitches\/\$\{p\.id\}`, \{ subject: [^,]+, body: [^}]+\}\)/);
  assert.match(src, /Saving changes moves it back to Draft/);
});

test('Today loads from /api/today and offers one follow-up and closing as no reply', () => {
  assert.equal(count(/^async function loadToday\(/gm), 1);
  assert.match(src, /api\('GET', '\/api\/today'/);
  assert.match(src, /\/followed-up`, \{ on: /);
  assert.match(src, /'I followed up'/);
  assert.match(src, /'Close as no reply'/);
  assert.match(src, /await loadToday\(\);/);
});

test('Today shows Margot\'s finds with Use and Dismiss, linking only https sources', () => {
  assert.equal(count(/^function opportunityCard\(/gm), 1);
  assert.match(src, /api\('GET', '\/api\/opportunities'/);
  assert.match(src, /\/use`\)/);
  assert.match(src, /\/dismiss`\)/);
  assert.match(src, /fillList\('today-opportunities'/);
  const card = src.slice(src.indexOf('function opportunityCard('));
  assert.match(card.slice(0, card.indexOf('\n}\n')), /safeLink\(/);
  assert.match(src, /function safeLink\([\s\S]*?protocol === 'https:'/);
});

test('a pitch to someone with no email shows their contact link instead of Open in Mail', () => {
  assert.match(src, /'Pitch through '/);
});

test('coverage saves once, reloads, and booked pitches offer Log coverage', () => {
  assert.equal(count(/^\$\('coverage-form'\)\.addEventListener\('submit'/gm), 1);
  assert.equal(count(/^async function loadCoverage\(/gm), 1);
  assert.match(src, /api\('POST', '\/api\/coverage'/);
  assert.match(src, /'Log coverage'/);
  assert.match(src, /await loadCoverage\(\);/);
});

test('the Crisis room loads its state, approves statements by hand, and Today shows the pause', () => {
  assert.equal(count(/^async function loadCrisis\(/gm), 1);
  assert.match(src, /api\('GET', '\/api\/crisis'\)/);
  assert.match(src, /\/approve`\)/);
  assert.match(src, /'Approve these words'/);
  assert.match(src, /'Use in this crisis'/);
  assert.match(src, /\$\('today-paused'\)\.hidden = !t\.paused;/);
  assert.match(src, /await loadCrisis\(\);/);
  for (const f of ['crisis-start-form', 'crisis-facts-form', 'crisis-log-form', 'crisis-close-form', 'statement-form', 'tell-form', 'chat-form']) {
    assert.equal(count(new RegExp(`^\\$\\('${f}'\\)\\.addEventListener\\('submit'`, 'gm')), 1, f);
  }
});

test('reloading the Crisis room keeps facts you are still typing', () => {
  assert.match(src, /if \(facts\.value === facts\.dataset\.loaded\) facts\.value = crisis\.facts;/);
  assert.match(src, /facts\.dataset\.loaded = crisis\.facts;/);
});

test('the deck offers only live brands, builds slides from /api/deck, and prints with the browser', () => {
  assert.equal(count(/^async function loadDeck\(/gm), 1);
  assert.match(src, /brands\.filter\(\(b\) => b\.status === 'live'\)/);
  assert.match(src, /api\('GET', `\/api\/deck\?/);
  assert.match(src, /\$\('deck-print'\)\.addEventListener\('click', \(\) => window\.print\(\)\);/);
});

test("the chat shows Margot's words as text, never as HTML, and keeps the message on failure", () => {
  const fn = src.slice(src.indexOf('function chatBubble('), src.indexOf('}\n', src.indexOf('function chatBubble(')));
  assert.match(fn, /textContent/);
  assert.doesNotMatch(fn, /innerHTML/);
  const handler = src.slice(src.indexOf("$('chat-form').addEventListener"));
  assert.match(handler.slice(0, 1200), /catch[\s\S]*chat-error/);
  assert.match(handler.slice(0, 1200), /reset\(\)/, 'the box is cleared only after a reply arrives');
});

test('chat sends the picked brand, and a Margot reply can start a pitch labelled hers', () => {
  const handler = src.slice(src.indexOf("$('chat-form').addEventListener"));
  assert.match(handler.slice(0, 900), /api\('POST', '\/api\/chat', \{ text, brandId: \$\('brand-switch'\)\.value \}\)/);
  const bubble = src.slice(src.indexOf('function chatBubble('), src.indexOf('function scrollChat('));
  assert.match(bubble, /Make a pitch from this/);
  assert.match(bubble, /fromChat = m\.id/);
  const pitch = src.slice(src.indexOf("$('pitch-form').addEventListener('submit'"), src.indexOf("$('angle-form').addEventListener"));
  assert.match(pitch, /form\.dataset\.fromChat[\s\S]*'\/api\/chat\/pitch'/);
  assert.match(pitch, /delete form\.dataset\.fromChat/);
});

test("a find card shows its requirements and Margot's ideas as text", () => {
  const card = src.slice(src.indexOf('function opportunityCard('), src.indexOf('function fillList('));
  assert.match(card, /What they ask for/);
  assert.match(card, /o\.requirements/);
  assert.match(card, /Ideas you could propose/);
  assert.match(card, /o\.ideas/);
  assert.doesNotMatch(card, /innerHTML/);
});

test("the terms screen shows your terms as text and can start an angle from one", () => {
  const card = src.slice(src.indexOf('function termCard('), src.indexOf('async function loadTerms('));
  assert.match(card, /Make an angle from this/);
  assert.match(card, /\$\('angle-form'\)/);
  assert.match(card, /AI draft/);
  assert.doesNotMatch(card, /innerHTML/);
  const opp = src.slice(src.indexOf('function opportunityCard('), src.indexOf('function fillList('));
  assert.match(opp, /Built on your term/);
});

test('overview cards are text, open their screen, and mark what is coming', () => {
  const card = src.slice(src.indexOf('function overviewCard('), src.indexOf('async function loadOverview('));
  assert.match(card, /location\.hash = `#\$\{c\.view\}`/);
  assert.match(card, /Coming next/);
  assert.doesNotMatch(card, /innerHTML/);
  assert.match(src, /await loadOverview\(\);/);
});

test("work cards show Margot's label and change status by hand", () => {
  const card = src.slice(src.indexOf('function workCard('), src.indexOf('async function loadWork('));
  assert.match(card, /Margot's idea/);
  assert.match(card, /api\('PATCH', `\/api\/work\/\$\{w\.id\}`/);
  assert.doesNotMatch(card, /innerHTML/);
  assert.equal((src.match(/^\$\('work-form'\)\.addEventListener\('submit'/gm) ?? []).length, 1);
});

test('people filters are chips by group, and every role has a label', async () => {
  const { ROLES } = await import('../contacts.js');
  for (const role of ROLES) assert.match(src, new RegExp(`'${role}': '|${role}: '`), role);
  const filters = src.slice(src.indexOf('function contactFilters('), src.indexOf('function contactFilters(') + 900);
  assert.match(filters, /c\.group === contactType/);
  const labels = src.match(/const CONTACT_GROUP_LABEL = \{[^}]*\}/)[0];
  for (const label of ['Press', 'Creators', 'Community', 'Public affairs', 'Team']) assert.match(labels, new RegExp(`'${label}'`), label);
  assert.match(filters, /CONTACT_GROUP_LABEL/);
  assert.doesNotMatch(filters, /innerHTML/);
});

test('a mention card links only https, labels Margot, and a negative one offers the Crisis room without opening it', () => {
  const card = src.slice(src.indexOf('function mentionCard('), src.indexOf('async function loadMentions('));
  assert.match(card, /safeLink\(m\.url/);
  assert.match(card, /Found by Margot/);
  assert.match(card, /m\.sentiment === 'negative'/);
  assert.match(card, /Open the Crisis room/);
  assert.match(card, /location\.hash = '#crisis'/);
  assert.doesNotMatch(card, /api\('POST', '\/api\/crisis/);
  assert.doesNotMatch(card, /innerHTML/);
});

test('story cards show your words as text, pick for the deck by hand, and Publishing Desk opens on its own port', () => {
  const card = src.slice(src.indexOf('function storyCard('), src.indexOf('async function loadStories('));
  assert.match(card, /textContent: s\.story/);
  assert.match(card, /api\('PATCH', `\/api\/stories\/\$\{s\.id\}`, \{ inDeck/);
  assert.doesNotMatch(card, /innerHTML/);
  assert.match(src, /function publishingDeskUrl\(/);
  assert.match(src, /8453[\s\S]{0,80}8452/);
});

test('event cards tick their checklist by hand, and a find can become an event without saving anything', () => {
  const card = src.slice(src.indexOf('function eventCard('), src.indexOf('async function loadEvents('));
  assert.match(card, /api\('PATCH', `\/api\/events\/\$\{e\.id\}`, \{ checklist/);
  assert.doesNotMatch(card, /innerHTML/);
  const opp = src.slice(src.indexOf('function opportunityCard('), src.indexOf('function fillList('));
  assert.match(opp, /Make it an event/);
  const start = src.slice(src.indexOf('function startEvent('), src.indexOf('function startEvent(') + 600);
  assert.match(start, /location\.hash = '#events'/);
  assert.doesNotMatch(start, /api\(/);
});

test('insight bars carry their number as text and a hover title, never colour alone', () => {
  const bars = src.slice(src.indexOf('function barList('), src.indexOf('async function loadInsights('));
  assert.match(bars, /title:/);
  assert.match(bars, /textContent: String\(r\.count\)/);
  assert.doesNotMatch(bars, /innerHTML/);
  const load = src.slice(src.indexOf('async function loadInsights('), src.indexOf('async function loadInsights(') + 2500);
  assert.match(load, /<table|el\('table'/);
});

test('season cards show pitch-by dates as text, mark passed ones, and link only https sources', () => {
  const card = src.slice(src.indexOf('function seasonCard('), src.indexOf('async function loadSeasons('));
  assert.match(card, /safeLink\(w\.sourceUrl/);
  assert.match(card, /passed/);
  assert.match(card, /pitchBy\.print/);
  assert.doesNotMatch(card, /innerHTML/);
});

test('Get ahead cards and season cards start a pitch, work item, event or story for that window', () => {
  const ahead = src.slice(src.indexOf('function aheadCard('), src.indexOf('\n}\n', src.indexOf('function aheadCard(')));
  assert.match(ahead, /planFor\(/);
  assert.doesNotMatch(ahead, /innerHTML/);
  const card = src.slice(src.indexOf('function seasonCard('), src.indexOf('async function loadSeasons('));
  assert.match(card, /planFor\(w, what\)/);
  for (const what of ['pitch', 'work', 'event', 'story']) assert.match(card, new RegExp(`start\\('${what}', `));
  assert.match(src, /fillList\('today-ahead', t\.getAhead\.map\(aheadCard\)/);
});

test('each of the four forms sends its window and forgets it after saving', () => {
  for (const id of ['pitch-form', 'work-form', 'event-form', 'story-form']) {
    const start = src.indexOf(`$('${id}').addEventListener('submit'`);
    const handler = src.slice(start, src.indexOf('\n});\n', start));
    assert.match(handler, /seasonId: f\.get\('seasonId'\)/, id);
    assert.match(handler, /clearSeason\(form\)/, id);
  }
});

test('a season card holds its plan: angle, ideas, done ticks, and what is tied to it', () => {
  const card = src.slice(src.indexOf('function seasonCard('), src.indexOf('async function loadSeasons('));
  assert.match(card, /planBox\(w\)/);
  const box = src.slice(src.indexOf('function planBox('), src.indexOf('\n}\n', src.indexOf('function planBox(')));
  assert.match(box, /api\('PATCH', `\/api\/seasons\/\$\{w\.id\}`, \{ plan:/);
  assert.match(box, /w\.tagged/);
  assert.match(box, /openPlan/);
  // A fieldset redrawn inside a closed <details> vanishes in Chromium (found 2026-12-22).
  assert.doesNotMatch(box, /fieldset/);
  assert.doesNotMatch(box, /innerHTML/);
});

test('a Get ahead card can be marked done, which ticks that step in the window plan', () => {
  const ahead = src.slice(src.indexOf('function aheadCard('), src.indexOf('\n}\n', src.indexOf('function aheadCard(')));
  assert.match(ahead, /done: \{ \[i\.what\]: true \}/);
});

test("Margot's suggested windows are labelled hers, show their source, and only you accept them", () => {
  const card = src.slice(src.indexOf('function suggestionCard('), src.indexOf('\n}\n', src.indexOf('function suggestionCard(')));
  assert.match(card, /Suggested by Margot/);
  assert.match(card, /safeLink\(w\.sourceUrl/);
  assert.match(card, /api\('POST', `\/api\/seasons\/\$\{w\.id\}\/\$\{what\}`\)/);
  assert.match(card, /'accept'/);
  assert.match(card, /'dismiss'/);
  assert.doesNotMatch(card, /innerHTML/);
  assert.match(src, /\/api\/seasons\?status=suggested/);
});

test("Margot's ideas for a window show labelled hers, and you choose which to add to your plan", () => {
  const box = src.slice(src.indexOf('function planBox('), src.indexOf('\n}\n', src.indexOf('function planBox(')));
  assert.match(box, /w\.margotIdeas/);
  assert.match(box, /From Margot/);
  assert.match(box, /Add to my ideas/);
});
