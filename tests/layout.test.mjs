import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), 'utf8');
const html = await read('index.html');
const css = await read('style.css');
const js = await read('app.js');

test('the page is a sidebar shell like Publishing Desk', () => {
  assert.match(html, /<div class="shell">/);
  assert.match(html, /<aside id="sidebar">[\s\S]*<p class="brand">PR Desk<\/p>/);
  assert.match(html, /class="new-post"[^>]*>\+ New pitch</);
  assert.doesNotMatch(html, /class="tabs"/);
});

test('every sidebar link opens a screen that exists, and every screen has a link', () => {
  const links = [...html.matchAll(/<a href="#([\w-]+)" data-view="\1">/g)].map((m) => m[1]);
  const views = [...html.matchAll(/<section id="view-([\w-]+)" data-view="\1"/g)].map((m) => m[1]);
  assert.deepEqual(links, ['overview', 'today', 'strategy', 'angles', 'terms', 'stories', 'seasons', 'board', 'work', 'events', 'coverage', 'deck', 'contacts', 'mentions', 'crisis', 'insights', 'margot']);
  assert.match(html, /<a href="#angles" data-view="angles">Brands and angles<\/a>/);
  assert.deepEqual(views.sort(), [...links].sort());
});

test('light mode is white; dark mode keeps its dark background', () => {
  const light = css.match(/:root \{[^}]*\}/)[0];
  assert.match(light, /--bg: #ffffff;/);
  assert.match(light, /--surface: #ffffff;/);
  const dark = css.match(/@media \(prefers-color-scheme: dark\) \{\s*:root \{[^}]*\}/)[0];
  assert.match(dark, /--bg: #1c1a22;/);
});

test('the sidebar collapses to pills on a phone', () => {
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*#sidebar nav a \{[^}]*border-radius: 999px/);
});

test('the sidebar has a brand switcher above the screens', () => {
  assert.match(html, /<aside id="sidebar">[\s\S]*<select id="brand-switch"[\s\S]*<option value="">All brands<\/option>[\s\S]*<nav/);
  assert.doesNotMatch(html, /project-filter|project-names/);
});

test('one function switches screens', () => {
  assert.equal((js.match(/^function showView\(/gm) ?? []).length, 1);
  assert.doesNotMatch(js, /function showTab\(/);
});

test('Today is the first screen and opens by default', () => {
  assert.match(html, /<nav class="views" aria-label="Home">\s*<a href="#overview" data-view="overview">Overview<\/a>\s*<a href="#today" data-view="today">Today<\/a>/);
  assert.match(html, /<section id="view-today" data-view="today">/);
  assert.match(html, /<section id="view-board" data-view="board" hidden>/);
  assert.match(js, /VIEWS\.includes\(hash\) \? hash : 'today'/);
  for (const id of ['today-opportunities', 'today-follow-ups', 'today-no-reply', 'today-ready', 'today-replies']) assert.match(html, new RegExp(`id="${id}"`));
});

test('Media and visibility holds Coverage, with its form and list', () => {
  assert.match(html, /<p class="grp">Media and visibility<\/p>\s*<nav class="views" aria-label="Media and visibility">[\s\S]*?<a href="#coverage" data-view="coverage">Coverage<\/a>/);
  assert.match(html, /<form id="coverage-form"[\s\S]*name="outlet"[\s\S]*name="title"[\s\S]*name="url" type="url"[\s\S]*name="date" type="date"[\s\S]*name="type"/);
  assert.match(html, /<ul id="coverage-list"/);
});

test('the Crisis room sits under Reputation with its parts', () => {
  assert.match(html, /<p class="grp">Reputation<\/p>\s*<nav class="views" aria-label="Reputation">\s*<a href="#mentions" data-view="mentions">Mentions<\/a>\s*<a href="#crisis" data-view="crisis">Crisis room<\/a>/);
  for (const id of ['crisis-start-form', 'crisis-open', 'crisis-steps', 'crisis-facts-form', 'crisis-log-form', 'crisis-log', 'crisis-close-form',
    'statement-form', 'statement-list', 'tell-form', 'tell-list', 'crisis-past', 'today-paused']) assert.match(html, new RegExp(`id="${id}"`), id);
});

test('Pitch deck sits under Press and prints one slide per landscape page with no app chrome', () => {
  assert.match(html, /<a href="#coverage" data-view="coverage">Coverage<\/a>\s*<a href="#deck" data-view="deck">Pitch deck<\/a>/);
  for (const id of ['deck-brand', 'deck-angles', 'deck-print', 'deck-slides']) assert.match(html, new RegExp(`id="${id}"`), id);
  const print = css.match(/@media print \{[\s\S]*?\n\}/)[0];
  assert.match(print, /#sidebar[^{]*\{[^}]*display: none/);
  assert.match(print, /\.slide \{[^}]*break-after: page/);
  assert.match(css, /@page \{[^}]*size: landscape/);
});

test('Margot has her own chat screen at the bottom of the sidebar', () => {
  assert.match(html, /<nav class="views" aria-label="Margot">\s*<a href="#margot" data-view="margot">Chat with Margot<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-margot"'));
  assert.match(view, /<ol id="chat-log"[^>]*aria-live="polite"/);
  assert.match(view, /<form id="chat-form"[\s\S]*<textarea[^>]*name="text"[\s\S]*<button[^>]*>Send to Margot<\/button>/);
  assert.match(view, /never approves or sends/i);
});

test('your research terms have their own screen, marked private', () => {
  assert.match(html, /<nav class="views" aria-label="Strategy">[\s\S]*?<a href="#terms" data-view="terms">Your terms<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-terms"'));
  assert.match(view, /<input id="terms-search"/);
  assert.match(view, /<ul id="terms-list"/);
  assert.match(view, /private research/i);
});

test('the sidebar is grouped like the 15-component plan', () => {
  const groups = [...html.matchAll(/<p class="grp">([^<]+)<\/p>/g)].map((m) => m[1]);
  assert.deepEqual(groups, ['Strategy', 'Media and visibility', 'Relationships', 'Reputation', 'Measure', 'Margot']);
  assert.match(html, /<section id="view-overview" data-view="overview"[\s\S]*<ul id="overview-list"/);
});

test('Strategy and positioning has its form', () => {
  assert.match(html, /<nav class="views" aria-label="Strategy">\s*<a href="#strategy" data-view="strategy">Strategy and positioning<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-strategy"'));
  for (const name of ['positioning', 'differentiators', 'objectives', 'audiences', 'coreMessage', 'proofPoints', 'say', 'avoid']) assert.match(view, new RegExp(`name="${name}"`), name);
});

test('Work has filters, a list and an add form', () => {
  assert.match(html, /<a href="#board" data-view="board">Pitch board<\/a>\s*<a href="#work" data-view="work">Work<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-work"'));
  assert.match(view, /<div id="work-filters"/);
  assert.match(view, /<ul id="work-list"/);
  assert.match(view, /<form id="work-form"[\s\S]*name="type"[\s\S]*name="title"[\s\S]*name="brandId"[\s\S]*name="due" type="date"/);
});

test('People and partners has a filter per type and a role picker that matches the server', async () => {
  const { ROLES } = await import('../contacts.js');
  assert.match(html, /<nav class="views" aria-label="Relationships">\s*<a href="#contacts" data-view="contacts">People and partners<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-contacts"'), html.indexOf('</section>', html.indexOf('<section id="view-contacts"')));
  assert.match(view, /<h2>People and partners<\/h2>/);
  assert.match(view, /<div id="contact-filters"[^>]*><\/div>\s*<ul id="contact-list">/);
  const roles = [...view.matchAll(/<option value="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(roles, ROLES);
});

test('Mentions sits under Reputation, before the Crisis room, with its list, check, watch list and form', () => {
  assert.match(html, /<nav class="views" aria-label="Reputation">\s*<a href="#mentions" data-view="mentions">Mentions<\/a>\s*<a href="#crisis" data-view="crisis">Crisis room<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-mentions"'), html.indexOf('</section>', html.indexOf('<section id="view-mentions"')));
  assert.match(view, /<div id="reputation-check"/);
  assert.match(view, /<ul id="mention-list"/);
  assert.match(view, /<form id="watch-form"[\s\S]*name="names"/);
  assert.match(view, /<form id="mention-form"[\s\S]*name="url" type="url"[\s\S]*name="title"[\s\S]*name="sentiment"[\s\S]*name="on" type="date"/);
});

test('Story bank sits under Strategy after Your terms, with its list, form and a Publishing Desk link', () => {
  assert.match(html, /<a href="#terms" data-view="terms">Your terms<\/a>\s*<a href="#stories" data-view="stories">Story bank<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-stories"'), html.indexOf('</section>', html.indexOf('<section id="view-stories"')));
  assert.match(view, /<ul id="story-list"/);
  assert.match(view, /<a id="publishing-desk-link"/);
  assert.match(view, /<form id="story-form"[\s\S]*name="title"[\s\S]*<textarea name="story"[\s\S]*name="brandId"[\s\S]*name="angleId"[\s\S]*name="terms"/);
});

test('Events sits under Media and visibility after Work, and Today has event follow-ups', () => {
  assert.match(html, /<a href="#work" data-view="work">Work<\/a>\s*<a href="#events" data-view="events">Events<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-events"'), html.indexOf('</section>', html.indexOf('<section id="view-events"')));
  assert.match(view, /<ul id="event-list"/);
  assert.match(view, /<form id="event-form"[\s\S]*name="title"[\s\S]*name="date" type="date"[\s\S]*name="role"[\s\S]*name="place"[\s\S]*name="url" type="url"/);
  assert.match(html, /<ul id="today-events" class="today-list">/);
});

test('Insights has its own Measure group, with funnel, coverage, mentions, objectives and a table view', () => {
  assert.match(html, /<p class="grp">Measure<\/p>\s*<nav class="views" aria-label="Measure">\s*<a href="#insights" data-view="insights">Insights<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-insights"'), html.indexOf('</section>', html.indexOf('<section id="view-insights"')));
  for (const id of ['insights-funnel', 'insights-coverage', 'insights-mentions', 'insights-objectives', 'insights-empty']) assert.match(view, new RegExp(`id="${id}"`), id);
});

test('Seasons sits under Strategy after Story bank, with its list, add form and lead times', () => {
  assert.match(html, /<a href="#stories" data-view="stories">Story bank<\/a>\s*<a href="#seasons" data-view="seasons">Seasons<\/a>/);
  const view = html.slice(html.indexOf('<section id="view-seasons"'), html.indexOf('</section>', html.indexOf('<section id="view-seasons"')));
  assert.match(view, /<div id="season-list"/);
  assert.match(view, /<form id="season-form"[\s\S]*name="name"[\s\S]*name="start" type="date"[\s\S]*name="end" type="date"[\s\S]*name="kind"[\s\S]*name="sourceUrl" type="url"/);
  assert.match(view, /<form id="lead-form"[\s\S]*name="printMonths"[\s\S]*name="podcastWeeks"[\s\S]*name="onlineWeeks"[\s\S]*name="postsWeeks"/);
});

// Found 2026-12-22 in the browser: a fieldset redrawn while its <details> was closed came back 0x0
// in Chromium, so its brand checkboxes vanished the second time you added a window.
test('the Seasons brand picker is a plain group, not a fieldset that can vanish', () => {
  assert.match(html, /<div id="season-brands" role="group" aria-label="Fits these brands"><\/div>/);
});

test('Today opens with Get ahead, before Margot\'s finds', () => {
  assert.match(html, /<p id="today-paused" class="paused-banner" hidden><\/p>\s*<h3 class="today-head">Get ahead<\/h3>\s*<ul id="today-ahead" class="today-list"><\/ul>\s*<h3 class="today-head">Opportunities from Margot<\/h3>/);
});

test('the pitch, work, event and story forms can each carry the window they are for', () => {
  for (const id of ['pitch-form', 'work-form', 'event-form', 'story-form']) {
    const form = html.slice(html.indexOf(`<form id="${id}">`), html.indexOf('</form>', html.indexOf(`<form id="${id}">`)));
    assert.match(form, /<input type="hidden" name="seasonId">/, id);
    assert.match(form, /<p class="hint season-tag" hidden><\/p>/, id);
  }
});

test("Seasons shows Margot's suggested windows above your own, hidden when there are none", () => {
  assert.match(html, /<div id="season-suggested" hidden>\s*<h3 class="today-head">Margot suggests<\/h3>\s*<ul id="season-suggestions" class="work-list"><\/ul>\s*<\/div>\s*<div id="season-list">/);
});
