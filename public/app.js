const $ = (id) => document.getElementById(id);
const ROLE = {
  journalist: 'Journalist', 'podcast host': 'Podcast host', editor: 'Editor', newsletter: 'Newsletter', event: 'Event',
  'creator': 'Creator', 'community partner': 'Community partner', 'policymaker or institution': 'Policymaker or institution', 'team': 'Team',
};
const CONTACT_GROUP_LABEL = { press: 'Press', creators: 'Creators', community: 'Community', public: 'Public affairs', internal: 'Team' };
let contactType = '';
const split = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Something went wrong');
  return json;
}

function contactCard(c) {
  const where = [ROLE[c.role] ?? c.role, c.outlet].filter(Boolean).join(' · ');
  const card = el('li', { className: 'contact' + (c.doNotContact ? ' dnc' : '') },
    el('strong', { textContent: c.name }),
    el('span', { className: 'kind', textContent: where }),
  );
  if (c.email) card.append(el('a', { href: `mailto:${c.email}`, textContent: c.email }));
  if (c.beats.length) card.append(el('span', { className: 'meta', textContent: c.beats.join(', ') }));
  for (const link of c.links) {
    if (/^https:\/\//.test(link)) card.append(el('a', { href: link, textContent: link, target: '_blank', rel: 'noopener' }));
  }
  if (c.notes) card.append(el('p', { className: 'meta', textContent: c.notes }));
  if (c.doNotContact) card.append(el('p', { className: 'warn', textContent: 'Do not contact' }));
  const toggle = el('button', { type: 'button', textContent: c.doNotContact ? 'Allow contact again' : 'Mark do not contact' });
  toggle.addEventListener('click', async () => {
    try { await api('PATCH', `/api/contacts/${c.id}`, { doNotContact: !c.doNotContact }); await load(); } catch (err) { showError(err.message); }
  });
  card.append(el('div', { className: 'actions' }, toggle));
  return card;
}

// One chip per group; the list shows the picked group, or everyone.
function contactFilters() {
  $('contact-filters').replaceChildren(...[['', 'Everyone'], ...Object.entries(CONTACT_GROUP_LABEL)].map(([key, label]) => {
    const chip = el('button', { type: 'button', className: key === contactType ? 'on' : '', textContent: label });
    chip.addEventListener('click', () => { contactType = key; contactFilters(); });
    return chip;
  }));
  const shown = contacts.filter((c) => !contactType || c.group === contactType);
  $('contact-list').replaceChildren(...(shown.length
    ? shown.map(contactCard)
    : [el('li', { className: 'hint', textContent: contactType ? `No ${CONTACT_GROUP_LABEL[contactType].toLowerCase()} yet.` : 'No one yet.' })]));
}

const STATUS = { idea: 'Ideas', draft: 'Drafts', ready: 'Ready to send', sent: 'Sent', replied: 'Replied', booked: 'Booked', declined: 'Declined', 'no-reply': 'No reply' };
// What you can do from each column. "Ready" comes only from approval (next slice).
const ACTIONS = {
  draft: [['idea', 'Back to idea']],
  ready: [['sent', 'Mark sent'], ['draft', 'Back to draft']],
  sent: [['replied', 'They replied'], ['no-reply', 'No reply']],
  replied: [['booked', 'Booked'], ['declined', 'Declined'], ['sent', 'Waiting again']],
  'no-reply': [['replied', 'They replied']],
};
const today = () => new Date().toLocaleDateString('en-CA');
let brands = [];
let contacts = [];
let angles = [];
let pitchCounts = new Map();

async function move(id, status, sentOn) {
  const body = { status };
  if (sentOn) body.sentOn = sentOn;
  try { await api('POST', `/api/pitches/${id}/status`, body); await load(); } catch (err) { showError(err.message); }
}

const EDITABLE_STATUSES = ['idea', 'draft', 'ready'];

function editForm(p) {
  const subject = el('input', { name: 'subject', value: p.subject ?? '', ariaLabel: 'Subject' });
  const body = el('textarea', { name: 'body', rows: 8, value: p.body ?? '', ariaLabel: 'Pitch text' });
  const save = el('button', { type: 'submit', className: 'primary', textContent: 'Save changes' });
  const form = el('form', { className: 'edit-pitch' },
    el('label', {}, 'Subject', subject),
    el('label', {}, 'Pitch', body),
    ...(p.status === 'ready' ? [el('p', { className: 'hint', textContent: 'Saving changes moves it back to Draft, so you approve the new text again.' })] : []),
    save);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    try { await api('PATCH', `/api/pitches/${p.id}`, { subject: subject.value, body: body.value }); await load(); }
    catch (err) { showError(err.message); save.disabled = false; }
  });
  return el('details', { className: 'edit' }, el('summary', { textContent: 'Edit text' }), form);
}

function pitchCard(p) {
  const who = p.contact ? [...new Set([p.contact.name, p.contact.outlet].filter(Boolean))].join(' · ') : 'Unknown contact';
  const card = el('li', { className: `pitch ${p.status}` },
    el('span', { className: 'kind', textContent: p.brand?.name ?? '' }),
    el('strong', { textContent: p.subject || '(no subject yet)' }),
    el('span', { className: 'meta', textContent: who + (p.angle ? ` · ${p.angle}` : '') }),
  );
  if (p.draftedBy === 'margot') card.append(el('span', { className: 'by-margot', textContent: 'Drafted by Margot' }));
  if (p.margotNote) card.append(el('span', { className: 'meta', textContent: `Margot: ${p.margotNote}` }));
  if (p.sourceUrl) card.append(el('span', { className: 'meta' }, safeLink(p.sourceUrl, 'Where Margot found this')));
  if (p.status === 'ready') card.append(el('span', { className: 'st', textContent: `Approved ${p.approvedAt?.slice(0, 10) ?? ''}`.trim() }));
  if (p.sentAt) card.append(el('span', { className: 'meta', textContent: `Sent ${p.sentAt.slice(0, 10)}` }));
  if (p.body) card.append(el('details', {}, el('summary', { textContent: 'Read pitch' }), el('p', { className: 'pitch-body', textContent: p.body })));
  if (EDITABLE_STATUSES.includes(p.status)) card.append(editForm(p));
  const row = el('div', { className: 'actions' });
  if (p.status === 'draft') {
    const approve = el('button', { type: 'button', className: 'primary', textContent: 'Approve this text' });
    approve.addEventListener('click', async () => {
      try { await api('POST', `/api/pitches/${p.id}/approve`); await load(); } catch (err) { showError(err.message); }
    });
    row.append(approve);
  }
  if (p.mailto && p.status === 'ready') row.append(el('a', { className: 'button', href: p.mailto, textContent: 'Open in Mail' }));
  if (!p.mailto && p.contact?.links?.length) card.append(el('span', { className: 'meta' }, 'Pitch through ', safeLink(p.contact.links[0], 'their page')));
  for (const [to, label] of ACTIONS[p.status] ?? []) {
    const b = el('button', { type: 'button', textContent: label });
    if (to === 'sent' && p.status === 'ready') {
      const date = el('input', { type: 'date', value: today(), ariaLabel: 'Date you sent it' });
      b.addEventListener('click', () => move(p.id, to, date.value));
      row.append(el('label', { className: 'sent-on' }, 'Sent on ', date));
    } else {
      b.addEventListener('click', () => move(p.id, to));
    }
    row.append(b);
  }
  if (p.status === 'booked') {
    const log = el('button', { type: 'button', className: 'primary', textContent: 'Log coverage' });
    log.addEventListener('click', () => startCoverage(p));
    row.append(log);
  }
  if (p.history.length > 1) {
    const undo = el('button', { type: 'button', textContent: 'Undo' });
    undo.addEventListener('click', async () => {
      try { await api('POST', `/api/pitches/${p.id}/undo`); await load(); } catch (err) { showError(err.message); }
    });
    row.append(undo);
  }
  card.append(row);
  return card;
}

async function loadBoard() {
  const brandId = $('brand-switch').value;
  const board = await api('GET', '/api/board' + (brandId ? `?brand=${encodeURIComponent(brandId)}` : ''));
  $('board-brand').textContent = brands.find((b) => b.id === brandId)?.name ?? 'All brands';
  if (!brandId) {
    pitchCounts = new Map();
    for (const p of Object.values(board.columns).flat()) if (p.angleId) pitchCounts.set(p.angleId, (pitchCounts.get(p.angleId) ?? 0) + 1);
  }
  const columns = Object.entries(board.columns).filter(([, list]) => list.length);
  $('board').replaceChildren(...(columns.length
    ? columns.map(([status, list]) => el('section', { className: 'column' },
      el('h3', { textContent: `${STATUS[status]} (${list.length})` }),
      el('ul', {}, ...list.map(pitchCard))))
    : [el('p', { className: 'hint', textContent: 'No pitches yet. Start one below.' })]));
}

const shortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function followUpCard(p, closing) {
  const who = p.contact ? [p.contact.name, p.contact.outlet].filter(Boolean).join(' · ') : 'Unknown contact';
  const card = el('li', { className: 'pitch sent' },
    el('span', { className: 'kind', textContent: p.brand?.name ?? '' }),
    el('strong', { textContent: p.subject }),
    el('span', { className: 'meta', textContent: who }),
    el('span', { className: 'st', textContent: closing
      ? `Followed up ${shortDay(p.followedUpOn)}, no answer yet`
      : `Sent ${shortDay(p.sentAt.slice(0, 10))}, follow-up due ${shortDay(p.followUpOn)}` }));
  const row = el('div', { className: 'actions' });
  if (closing) {
    const close = el('button', { type: 'button', className: 'primary', textContent: 'Close as no reply' });
    close.addEventListener('click', () => move(p.id, 'no-reply'));
    row.append(close);
  } else {
    if (p.contact?.email) {
      const href = `mailto:${p.contact.email}?subject=${encodeURIComponent(`Re: ${p.subject}`)}`;
      row.append(el('a', { className: 'button', href, textContent: 'Write follow-up in Mail' }));
    }
    const date = el('input', { type: 'date', value: today(), ariaLabel: 'Date you followed up' });
    const done = el('button', { type: 'button', className: 'primary', textContent: 'I followed up' });
    done.addEventListener('click', async () => {
      try { await api('POST', `/api/pitches/${p.id}/followed-up`, { on: date.value }); await load(); } catch (err) { showError(err.message); }
    });
    row.append(el('label', { className: 'sent-on' }, 'On ', date), done);
  }
  const replied = el('button', { type: 'button', textContent: 'They replied' });
  replied.addEventListener('click', () => move(p.id, 'replied'));
  row.append(replied);
  card.append(row);
  return card;
}

function safeLink(url, label) {
  try {
    if (new URL(url).protocol === 'https:') return el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: label });
  } catch { /* not a URL */ }
  return el('span', { textContent: label });
}

const SOURCE = { bluesky: 'Bluesky request', email: 'Email digest', web: 'Web search' };
const ROUTE = { email: 'Email', form: 'Form', link: 'Booking link', dm: 'Message' };

const IDEA_LABEL = { talk: 'Talk', workshop: 'Workshop', panel: 'Panel', episode: 'Episode', essay: 'Essay', story: 'Story', other: 'Idea' };

function opportunityCard(o) {
  const who = [o.requester, o.outlet].filter(Boolean).join(' · ');
  const card = el('li', { className: 'pitch opportunity' },
    el('span', { className: 'kind', textContent: [o.brand?.name, o.angle].filter(Boolean).join(' · ') }),
    el('strong', { textContent: o.title }));
  if (who) card.append(el('span', { className: 'meta', textContent: who }));
  if (o.whyFit) card.append(el('span', { className: 'by-margot', textContent: `Margot: ${o.whyFit}` }));
  if (o.deadline) card.append(el('span', { className: 'st', textContent: `Deadline ${shortDay(o.deadline)}` }));
  if (o.request) card.append(el('details', {}, el('summary', { textContent: 'Read the request' }), el('p', { className: 'pitch-body', textContent: o.request })));
  if (o.requirements?.length) {
    card.append(el('details', { open: true }, el('summary', { textContent: 'What they ask for' }),
      el('ul', { className: 'reqs' }, ...o.requirements.map((r) => el('li', { textContent: r })))));
  }
  if (o.ideas?.length) {
    card.append(el('details', { open: true }, el('summary', { textContent: 'Ideas you could propose' }),
      el('ul', { className: 'ideas' }, ...o.ideas.map((i) => el('li', {},
        el('span', { className: 'idea-format', textContent: IDEA_LABEL[i.format] ?? i.format }),
        el('strong', { textContent: i.title }),
        ...(i.pitch ? [el('span', { className: 'meta', textContent: i.pitch })] : []),
        ...(i.terms?.length ? [el('span', { className: 'by-margot', textContent: `Built on your term: ${i.terms.join(', ')}` })] : []))))));
  }
  const reach = o.contact.kind === 'email' ? el('span', { textContent: o.contact.value }) : safeLink(o.contact.value, 'open');
  card.append(el('span', { className: 'meta' }, `${ROUTE[o.contact.kind] ?? 'Contact'}: `, reach, ' · ', safeLink(o.sourceUrl, `Found via ${SOURCE[o.source] ?? o.source}`)));
  const use = el('button', { type: 'button', className: 'primary', textContent: o.draftSubject ? 'Use Margot\'s draft' : 'Use' });
  use.addEventListener('click', async () => {
    try { await api('POST', `/api/opportunities/${o.id}/use`); await load(); } catch (err) { showError(err.message); }
  });
  const dismiss = el('button', { type: 'button', textContent: 'Dismiss' });
  dismiss.addEventListener('click', async () => {
    try { await api('POST', `/api/opportunities/${o.id}/dismiss`); await load(); } catch (err) { showError(err.message); }
  });
  const asEvent = el('button', { type: 'button', textContent: 'Make it an event' });
  asEvent.addEventListener('click', () => startEvent(o));
  card.append(el('div', { className: 'actions' }, use, dismiss, asEvent));
  return card;
}

function fillList(id, items, empty) {
  $(id).replaceChildren(...(items.length ? items : [el('li', { className: 'hint', textContent: empty })]));
}

async function loadToday() {
  const brandId = $('brand-switch').value;
  const q = brandId ? `?brand=${encodeURIComponent(brandId)}` : '';
  const [t, finds] = await Promise.all([api('GET', '/api/today' + q), api('GET', '/api/opportunities' + q)]);
  $('today-paused').hidden = !t.paused;
  if (t.paused) $('today-paused').textContent = `Crisis open: ${t.paused.title}. Follow-ups are paused, and it's a good time to pause scheduled posts in Publishing Desk too.`;
  fillList('today-opportunities', finds.map(opportunityCard), 'No new finds from Margot.');
  $('today-date').textContent = new Date(`${t.today}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  fillList('today-follow-ups', t.followUpsDue.map((p) => followUpCard(p, false)), 'No follow-ups due.');
  fillList('today-ready', t.readyToSend.map(pitchCard), 'Nothing approved and waiting to send.');
  fillList('today-replies', t.repliesWaiting.map(pitchCard), 'No replies waiting on you.');
  fillList('today-no-reply', t.noReplyDue.map((p) => followUpCard(p, true)), 'Nothing to close.');
  fillList('today-events', t.eventFollowUps.map(eventCard), 'No event follow-ups due.');
  fillList('today-ahead', t.getAhead.map(aheadCard), 'Nothing to get ahead on in the next two weeks. Add windows in Seasons.');
}

const COVERAGE_TYPE = { article: 'Article', podcast: 'Podcast', quote: 'Quote', mention: 'Mention', video: 'Video', talk: 'Talk' };

function coverageCard(c) {
  const card = el('li', { className: 'pitch coverage' },
    el('span', { className: 'kind', textContent: [c.brand?.name, COVERAGE_TYPE[c.type]].filter(Boolean).join(' · ') }),
    el('strong', {}, c.url ? safeLink(c.url, c.title) : c.title),
    el('span', { className: 'meta', textContent: `${c.outlet} · ${shortDay(c.date)} ${c.date.slice(0, 4)}` }));
  if (c.pitch) card.append(el('span', { className: 'meta', textContent: `From your pitch: ${c.pitch.subject}` }));
  return card;
}

async function loadCoverage() {
  const brandId = $('brand-switch').value;
  const list = await api('GET', '/api/coverage' + (brandId ? `?brand=${encodeURIComponent(brandId)}` : ''));
  fillList('coverage-list', list.map(coverageCard), 'No coverage logged yet. When a booked pitch runs, log it here.');
}

function startCoverage(p) {
  const form = $('coverage-form');
  form.reset();
  form.elements.pitchId.value = p.id;
  form.elements.brandId.value = p.brandId;
  form.elements.outlet.value = p.contact?.outlet ?? '';
  form.elements.date.value = today();
  $('coverage-pitch').textContent = `For your pitch: ${p.subject}`;
  $('coverage-pitch').hidden = false;
  $('add-coverage').open = true;
  location.hash = '#coverage';
}

const deckPicks = new Map(); // brand id -> chosen angle ids, in order

function slide(kind, ...children) {
  return el('section', { className: `slide slide-${kind}` }, ...children);
}

function renderSlides(d) {
  return d.slides.map((s) => {
    if (s.kind === 'cover') return slide('cover', el('p', { className: 'slide-kicker', textContent: 'Media kit' }), el('h1', { textContent: s.title }),
      ...(s.oneLine ? [el('p', { className: 'slide-lead', textContent: s.oneLine })] : []), ...(s.url ? [el('p', { textContent: s.url.replace(/^https:\/\//, '') })] : []));
    if (s.kind === 'about') return slide('about', el('h2', { textContent: 'About' }), el('p', { className: 'slide-lead', textContent: s.bio }));
    if (s.kind === 'angles') return slide('angles', el('h2', { textContent: 'Story angles' }), el('div', { className: 'slide-cols' },
      ...s.angles.map((a) => el('div', {}, el('h3', { textContent: a.title }), ...(a.hook ? [el('p', { textContent: a.hook })] : []),
        ...(a.proofPoints.length ? [el('ul', {}, ...a.proofPoints.map((p) => el('li', { textContent: p })))] : [])))));
    if (s.kind === 'stories') return slide('stories', el('h2', { textContent: 'Stories' }), el('div', { className: 'slide-cols' },
      ...s.stories.map((st) => el('div', {}, el('h3', { textContent: st.title }), el('p', { className: 'story-text', textContent: st.story })))));
    if (s.kind === 'seen') return slide('seen', el('h2', { textContent: 'As seen in' }), el('ul', { className: 'seen-list' },
      ...s.items.map((c) => el('li', {}, el('strong', { textContent: c.outlet }), ` ${c.title}`))));
    return slide('contact', el('h2', { textContent: 'Get in touch' }),
      ...(s.email ? [el('p', { className: 'slide-lead', textContent: s.email })] : []), ...(s.url ? [el('p', { textContent: s.url.replace(/^https:\/\//, '') })] : []));
  });
}

async function loadDeck() {
  const live = brands.filter((b) => b.status === 'live');
  fill($('deck-brand'), live, (b) => b.name);
  const brandId = $('deck-brand').value;
  if (!brandId) {
    $('deck-angles').replaceChildren();
    $('deck-slides').replaceChildren(el('p', { className: 'hint', textContent: 'No live brands yet. Set a brand to Live under Brands and angles to make its deck.' }));
    $('deck-print').disabled = true;
    return;
  }
  $('deck-print').disabled = false;
  // No saved picks means "use the first three"; an emptied list means "no angles".
  const saved = deckPicks.get(brandId);
  const picks = saved ? (saved.length ? saved : ['none']) : [];
  const d = await api('GET', `/api/deck?brand=${encodeURIComponent(brandId)}&angles=${picks.map(encodeURIComponent).join(',')}`);
  const shown = new Set(d.slides.find((s) => s.kind === 'angles')?.angles.map((a) => a.id) ?? []);
  $('deck-angles').replaceChildren(el('legend', { textContent: 'Story angles in this deck' }), ...d.available.map((a) => {
    const box = el('input', { type: 'checkbox', checked: shown.has(a.id) });
    box.addEventListener('change', () => {
      const now = [...shown].filter((id) => id !== a.id);
      if (box.checked) now.push(a.id);
      deckPicks.set(brandId, now.slice(0, 3));
      loadDeck().catch((err) => showError(err.message));
    });
    return el('label', { className: 'inline' }, box, ` ${a.title}`);
  }));
  $('deck-slides').replaceChildren(...renderSlides(d));
}

let crisis = null;
const LOG_LABEL = { opened: 'Started', 'press-question': 'Press question', response: 'What I said', note: 'Note', statement: 'Statement used', told: 'Told', closed: 'Closed' };
const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function crisisCall(method, url, body) {
  try { await api(method, url, body); await loadCrisis(); await loadToday(); } catch (err) { showError(err.message); }
}

function statementCard(s, forCrisis) {
  const card = el('li', { className: `pitch statement ${s.status}` },
    el('span', { className: 'kind', textContent: s.status === 'approved' ? 'Approved' : 'Draft' }),
    el('strong', { textContent: s.title }),
    el('p', { className: 'pitch-body', textContent: s.text }));
  if (s.draftedBy === 'margot') card.append(el('span', { className: 'by-margot', textContent: 'Drafted by Margot' }));
  const row = el('div', { className: 'actions' });
  if (s.status !== 'approved') {
    const ok = el('button', { type: 'button', className: 'primary', textContent: 'Approve these words' });
    ok.addEventListener('click', () => crisisCall('POST', `/api/statements/${s.id}/approve`));
    row.append(ok);
  } else if (forCrisis) {
    const use = el('button', { type: 'button', className: 'primary', textContent: 'Use in this crisis' });
    use.addEventListener('click', async () => {
      try { await navigator.clipboard?.writeText(s.text); } catch { /* copying is a bonus */ }
      crisisCall('POST', `/api/statements/${s.id}/use`, { crisisId: crisis.id });
    });
    row.append(use);
  }
  if (!forCrisis) {
    const edit = el('details', { className: 'edit' }, el('summary', { textContent: 'Edit words' }));
    const words = el('textarea', { rows: 4, value: s.text, ariaLabel: 'Statement words' });
    const save = el('button', { type: 'button', textContent: 'Save (needs approval again)' });
    save.addEventListener('click', () => crisisCall('PATCH', `/api/statements/${s.id}`, { text: words.value }));
    edit.append(el('form', { className: 'edit-pitch' }, words, save));
    card.append(edit);
  }
  card.append(row);
  return card;
}

function tellItem(p, forCrisis) {
  const told = forCrisis && crisis.log.some((e) => e.kind === 'told' && e.text === p.name);
  const li = el('li', {}, el('span', { textContent: p.how ? `${p.name} (${p.how})` : p.name }));
  if (forCrisis) {
    const b = el('button', { type: 'button', textContent: told ? 'Told' : 'Mark told', disabled: told });
    b.addEventListener('click', () => crisisCall('POST', `/api/crises/${crisis.id}/log`, { kind: 'told', text: p.name }));
    li.append(b);
  } else {
    const b = el('button', { type: 'button', textContent: 'Remove' });
    b.addEventListener('click', () => crisisCall('DELETE', `/api/tell-first/${p.id}`));
    li.append(b);
  }
  return li;
}

async function loadCrisis() {
  const v = await api('GET', '/api/crisis');
  crisis = v.open;
  $('crisis-start-form').hidden = Boolean(crisis);
  $('crisis-open').hidden = !crisis;
  fillList('statement-list', v.statements.map((s) => statementCard(s, false)), 'No statements yet. Write one now, while things are calm.');
  fillList('tell-list', v.tellFirst.map((p) => tellItem(p, false)), 'Nobody on the list yet.');
  fillList('crisis-past', v.closed.map((c) => el('li', { className: 'pitch' },
    el('strong', { textContent: c.title }),
    el('span', { className: 'meta', textContent: `${when(c.openedAt)} to ${when(c.closedAt)} · ${c.log.length} log entries` }),
    ...(c.review ? [el('p', { className: 'pitch-body', textContent: c.review })] : []))), 'None so far.');
  if (!crisis) return;
  $('crisis-title').textContent = `Open since ${when(crisis.openedAt)}: ${crisis.title}. PR Desk follow-ups are paused. Pause scheduled posts in Publishing Desk too.`;
  $('crisis-steps').replaceChildren(...v.steps.map((step) => {
    const box = el('input', { type: 'checkbox', checked: crisis.steps[step.key] });
    box.addEventListener('change', () => crisisCall('PATCH', `/api/crises/${crisis.id}`, { steps: { [step.key]: box.checked } }));
    return el('li', { className: crisis.steps[step.key] ? 'done' : '' }, el('label', { className: 'inline' }, box, ` ${step.label}`));
  }));
  // Don't wipe facts that are typed but not saved yet when something else reloads the room.
  const facts = $('crisis-facts-form').elements.facts;
  facts.dataset.loaded ??= '';
  if (facts.value === facts.dataset.loaded) facts.value = crisis.facts;
  facts.dataset.loaded = crisis.facts;
  const approved = v.statements.filter((s) => s.status === 'approved');
  fillList('crisis-statements', approved.map((s) => statementCard(s, true)), 'No approved statements yet. Write and approve one under Holding statements below.');
  fillList('crisis-tell', v.tellFirst.map((p) => tellItem(p, true)), 'Nobody on your list. Add people under "Who hears it from you first" below.');
  $('crisis-log').replaceChildren(...crisis.log.map((e) => el('li', {},
    el('span', { className: 'meta', textContent: `${when(e.at)} · ${LOG_LABEL[e.kind] ?? e.kind}` }), el('span', { textContent: e.text }))));
}

const BRAND_STATUS = { 'in progress': 'In progress', 'launching soon': 'Launching soon', live: 'Live' };
const options = (list, label, empty) => [
  ...(empty ? [el('option', { value: '', textContent: empty })] : []),
  ...list.map((x) => el('option', { value: x.id, textContent: label(x) })),
];
function fill(select, list, label, empty) {
  const keep = select.value;
  select.replaceChildren(...options(list, label, empty));
  if ([...select.options].some((o) => o.value === keep)) select.value = keep;
}

function renderBrands() {
  const current = $('brand-switch').value || localStorage.getItem('pr-desk-brand') || '';
  fill($('brand-switch'), brands, (b) => b.name, 'All brands');
  $('brand-switch').value = brands.some((b) => b.id === current) ? current : '';
  for (const form of ['pitch-form', 'angle-form', 'coverage-form', 'crisis-start-form', 'statement-form']) {
    const select = $(form).elements.brandId;
    fill(select, brands, (b) => (b.kind === 'personal' ? `${b.name} (personal)` : b.name), 'Pick a brand');
    if (!select.value && $('brand-switch').value) select.value = $('brand-switch').value;
  }
}

function renderAngles() {
  const only = $('brand-switch').value;
  const shown = brands.filter((b) => !only || b.id === only);
  $('brand-groups').replaceChildren(...(shown.length ? shown.map((b) => {
    const list = angles.filter((a) => a.brandId === b.id);
    const used = (a) => pitchCounts.get(a.id) ?? 0;
    return el('section', { className: 'brandrow' },
      el('div', { className: 'bhead' },
        el('strong', { textContent: b.name }),
        el('span', { className: 'st', textContent: b.kind === 'personal' ? 'Personal brand' : BRAND_STATUS[b.status] }),
        ...(b.url || b.oneLine ? [el('span', { className: 'meta', textContent: [b.url.replace(/^https:\/\//, ''), b.oneLine].filter(Boolean).join(' · ') })] : [])),
      el('ul', { className: 'angle-grid' }, ...(list.length ? list.map((a) => el('li', { className: 'contact' },
        el('strong', { textContent: a.title }),
        ...(a.hook ? [el('span', { className: 'meta', textContent: a.hook })] : []),
        el('span', { className: 'meta', textContent: used(a) ? `Used in ${used(a)} pitch${used(a) === 1 ? '' : 'es'}` : 'Not used yet' })))
        : [el('li', { className: 'hint', textContent: 'No angles yet.' })])));
  }) : [el('p', { className: 'hint', textContent: 'No brands yet. Add your personal brand first.' })]));
  renderPitchAngles();
}

function renderPitchAngles() {
  const brandId = $('pitch-form').elements.brandId.value;
  fill($('pitch-form').elements.angleId, angles.filter((a) => a.brandId === brandId), (a) => a.title, 'No angle yet');
}

function renderContactPicker() {
  const select = $('pitch-form').elements.contactId;
  const keep = select.value;
  select.replaceChildren(el('option', { value: '', textContent: 'Pick a contact' }),
    ...contacts.map((c) => el('option', { value: c.id, textContent: c.outlet ? `${c.name} (${c.outlet})` : c.name })));
  select.value = keep;
}

async function load() {
  showError('');
  try {
    [brands, contacts, angles] = await Promise.all([api('GET', '/api/brands'), api('GET', '/api/contacts'), api('GET', '/api/angles')]);
    renderBrands();
    renderContactPicker();
    await loadBoard();
    await loadToday();
    await loadCoverage();
    await loadCrisis();
    await loadDeck();
    await loadChat();
    await loadTerms();
    await loadOverview();
    await loadStrategy();
    await loadWork();
    await loadMentions();
    await loadStories();
    await loadEvents();
    await loadInsights();
    await loadSeasons();
    renderAngles();
    contactFilters();
  } catch (err) { showError(err.message); }
}

$('contact-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/contacts', {
      name: f.get('name'), outlet: f.get('outlet'), role: f.get('role'), email: f.get('email'),
      beats: split(f.get('beats')), links: split(f.get('links')), notes: f.get('notes'),
      doNotContact: f.get('doNotContact') === 'on',
    });
    form.reset();
    $('add-contact').open = false;
    await load();
  } catch (err) { showError(err.message); }
});

$('brand-switch').addEventListener('change', (event) => {
  localStorage.setItem('pr-desk-brand', event.target.value);
  renderBrands();
  renderAngles();
  Promise.all([loadBoard(), loadToday(), loadCoverage(), loadOverview(), loadStrategy(), loadWork(), loadMentions(), loadStories(), loadEvents(), loadInsights(), loadSeasons()]).catch((err) => showError(err.message));
});

$('pitch-form').elements.brandId.addEventListener('change', renderPitchAngles);

$('brand-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/brands', {
      name: f.get('name'), kind: f.get('kind'), status: f.get('status'), url: f.get('url'),
      oneLine: f.get('oneLine'), pressEmail: f.get('pressEmail'), bio: f.get('bio'),
    });
    form.reset();
    $('add-brand').open = false;
    await load();
  } catch (err) { showError(err.message); }
});

$('coverage-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/coverage', {
      pitchId: f.get('pitchId'), brandId: f.get('brandId'), outlet: f.get('outlet'), title: f.get('title'),
      url: f.get('url'), date: f.get('date'), type: f.get('type'),
    });
    form.reset();
    $('coverage-pitch').hidden = true;
    $('add-coverage').open = false;
    await load();
  } catch (err) { showError(err.message); }
});

$('deck-brand').addEventListener('change', () => loadDeck().catch((err) => showError(err.message)));
$('deck-print').addEventListener('click', () => window.print());

$('crisis-start-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = new FormData(event.target);
  await crisisCall('POST', '/api/crises', { title: f.get('title'), brandId: f.get('brandId') });
  event.target.reset();
});

$('crisis-facts-form').addEventListener('submit', (event) => {
  event.preventDefault();
  crisisCall('PATCH', `/api/crises/${crisis.id}`, { facts: event.target.elements.facts.value, steps: { facts: true } });
});

$('crisis-log-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = new FormData(event.target);
  await crisisCall('POST', `/api/crises/${crisis.id}/log`, { kind: f.get('kind'), text: f.get('text') });
  event.target.elements.text.value = '';
});

$('crisis-close-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  await crisisCall('POST', `/api/crises/${crisis.id}/close`, { review: event.target.elements.review.value });
  event.target.reset();
});

$('statement-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = new FormData(event.target);
  await crisisCall('POST', '/api/statements', { title: f.get('title'), brandId: f.get('brandId'), text: f.get('text') });
  event.target.reset();
});

$('tell-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = new FormData(event.target);
  await crisisCall('POST', '/api/tell-first', { name: f.get('name'), how: f.get('how') });
  event.target.reset();
});

$('pitch-form').elements.contactId.addEventListener('change', async (event) => {
  const id = event.target.value;
  $('pitch-warnings').replaceChildren();
  if (!id) return;
  try {
    const warnings = await api('GET', `/api/contacts/${id}/warnings`);
    $('pitch-warnings').replaceChildren(...warnings.map((w) => el('p', { className: 'warn', textContent: w.message })));
  } catch (err) { showError(err.message); }
});

$('pitch-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    const fields = {
      contactId: f.get('contactId'), brandId: f.get('brandId'), angleId: f.get('angleId'),
      subject: f.get('subject'), body: f.get('body'), seasonId: f.get('seasonId'),
    };
    // Started from a Margot reply: saved as her draft, so it shows as hers and needs your approval.
    if (form.dataset.fromChat) await api('POST', '/api/chat/pitch', { ...fields, messageId: form.dataset.fromChat });
    else await api('POST', '/api/pitches', fields);
    delete form.dataset.fromChat;
    form.reset();
    clearSeason(form);
    $('pitch-warnings').replaceChildren();
    $('new-pitch').open = false;
    await load();
  } catch (err) { showError(err.message); }
});

$('angle-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/angles', {
      brandId: f.get('brandId'), title: f.get('title'), hook: f.get('hook'), story: f.get('story'),
      proofPoints: split(f.get('proofPoints')),
    });
    form.reset();
    await load();
  } catch (err) { showError(err.message); }
});

const perLine = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
const pairs = (v, a, b) => perLine(v).map((line) => { const [x, ...rest] = line.split('|'); return { [a]: x.trim(), [b]: rest.join('|').trim() }; });

async function loadStrategy() {
  const brandId = $('brand-switch').value;
  const form = $('strategy-form');
  $('strategy-pick').hidden = Boolean(brandId);
  form.hidden = !brandId;
  if (!brandId) return;
  const s = await api('GET', `/api/strategy/${encodeURIComponent(brandId)}`);
  const f = form.elements;
  f.positioning.value = s.positioning;
  f.differentiators.value = s.differentiators.join('\n');
  f.objectives.value = s.objectives.map((o) => (o.by ? `${o.text} | ${o.by}` : o.text)).join('\n');
  f.audiences.value = s.audiences.map((x) => (x.wants ? `${x.name} | ${x.wants}` : x.name)).join('\n');
  f.coreMessage.value = s.coreMessage;
  f.proofPoints.value = s.proofPoints.join('\n');
  f.say.value = s.say.join(', ');
  f.avoid.value = s.avoid.join(', ');
  $('strategy-saved').textContent = s.updatedAt ? `Saved ${new Date(s.updatedAt).toLocaleString()}` : 'Not saved yet';
}

$('strategy-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const brandId = $('brand-switch').value;
  if (!brandId) return;
  const f = event.target.elements;
  try {
    await api('PUT', `/api/strategy/${encodeURIComponent(brandId)}`, {
      positioning: f.positioning.value,
      differentiators: perLine(f.differentiators.value),
      objectives: pairs(f.objectives.value, 'text', 'by'),
      audiences: pairs(f.audiences.value, 'name', 'wants'),
      coreMessage: f.coreMessage.value,
      proofPoints: perLine(f.proofPoints.value),
      say: split(f.say.value),
      avoid: split(f.avoid.value),
    });
    await loadStrategy();
    await loadOverview();
  } catch (err) { showError(err.message); }
});

const WORK_TYPES = ['press release', 'interview prep', 'op-ed', 'keynote', 'expert comment', 'campaign', 'collaboration', 'community initiative', 'advocacy', 'team update'];
const WORK_STATUSES = ['idea', 'planning', 'in progress', 'pitched', 'done', 'dropped'];
const PART_LABEL = { media: 'Media relations', thought: 'Thought leadership', digital: 'Digital and social', creators: 'Creators', community: 'Community', public: 'Public affairs', internal: 'Internal' };
let workPart = '';
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function workCard(w) {
  const brand = brands.find((b) => b.id === w.brandId);
  const card = el('li', { className: `pitch work${['done', 'dropped'].includes(w.status) ? ' closed' : ''}` },
    el('span', { className: 'kind', textContent: [cap(w.type), PART_LABEL[w.part], brand?.name].filter(Boolean).join(' · ') }),
    el('strong', { textContent: w.title }));
  if (w.draftedBy === 'margot') card.append(el('span', { className: 'by-margot', textContent: "Margot's idea" }));
  if (w.due) card.append(el('span', { className: 'st', textContent: `Due ${shortDay(w.due)}` }));
  if (w.terms?.length) card.append(el('span', { className: 'meta', textContent: `Built on your term: ${w.terms.join(', ')}` }));
  if (w.notes) card.append(el('details', {}, el('summary', { textContent: 'Notes' }), el('p', { className: 'pitch-body', textContent: w.notes })));
  const status = el('select', { ariaLabel: 'Status' }, ...WORK_STATUSES.map((st) => el('option', { value: st, textContent: cap(st), selected: st === w.status })));
  status.addEventListener('change', async () => {
    try { await api('PATCH', `/api/work/${w.id}`, { status: status.value }); await loadWork(); await loadOverview(); } catch (err) { showError(err.message); }
  });
  card.append(el('label', { className: 'meta' }, 'Status ', status));
  return card;
}

async function loadWork() {
  const brandId = $('brand-switch').value;
  const q = new URLSearchParams();
  if (workPart) q.set('part', workPart);
  if (brandId) q.set('brand', brandId);
  const items = await api('GET', `/api/work${q.size ? `?${q}` : ''}`);
  $('work-filters').replaceChildren(...[['', 'All'], ...Object.entries(PART_LABEL)].map(([key, label]) => {
    const chip = el('button', { type: 'button', className: key === workPart ? 'on' : '', textContent: label });
    chip.addEventListener('click', () => { workPart = key; loadWork().catch((err) => showError(err.message)); });
    return chip;
  }));
  $('work-list').replaceChildren(...(items.length ? items.map(workCard) : [el('li', { className: 'hint', textContent: 'No work here yet.' })]));
  const f = $('work-form').elements;
  if (!f.type.options.length) {
    f.type.replaceChildren(...WORK_TYPES.map((t) => el('option', { value: t, textContent: cap(t) })));
    f.status.replaceChildren(...WORK_STATUSES.map((t) => el('option', { value: t, textContent: cap(t) })));
  }
  const keep = f.brandId.value || brandId;
  f.brandId.replaceChildren(el('option', { value: '', textContent: 'No brand' }), ...brands.map((b) => el('option', { value: b.id, textContent: b.name })));
  f.brandId.value = keep;
}

$('work-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/work', { type: f.get('type'), title: f.get('title'), brandId: f.get('brandId'), status: f.get('status'), due: f.get('due'), notes: f.get('notes'), seasonId: f.get('seasonId') });
    form.reset();
    clearSeason(form);
    $('add-work').open = false;
    await loadWork();
    await loadOverview();
  } catch (err) { showError(err.message); }
});

function overviewCard(c) {
  const card = el('li', { className: `comp${c.state === 'coming' ? ' coming' : ''}${c.alert ? ' alert' : ''}` },
    el('span', { className: 'n', textContent: String(c.n) }),
    el('strong', { textContent: c.name }),
    el('span', { className: 'meta', textContent: c.summary }));
  if (c.state === 'live') {
    const open = el('button', { type: 'button', textContent: 'Open' });
    open.addEventListener('click', () => { location.hash = `#${c.view}`; });
    card.append(open);
  } else {
    card.append(el('span', { className: 'pill-soft', textContent: 'Coming next' }));
  }
  return card;
}

async function loadOverview() {
  const brandId = $('brand-switch').value;
  const list = await api('GET', '/api/overview' + (brandId ? `?brand=${encodeURIComponent(brandId)}` : ''));
  $('overview-list').replaceChildren(...list.map(overviewCard));
}

let allTerms = [];

function termCard(t) {
  const card = el('li', { className: 'pitch term' },
    el('span', { className: 'kind', textContent: t.kind ?? 'term' }),
    el('strong', { textContent: t.name }));
  if (t.about) card.append(el('p', { className: 'pitch-body', textContent: t.about }));
  if (t.bestDescribes) card.append(el('details', {}, el('summary', { textContent: 'Best describes' }), el('p', { className: 'meta', textContent: t.bestDescribes })));
  if (t.differs) card.append(el('details', {}, el('summary', { textContent: 'How it differs' }), el('p', { className: 'meta', textContent: t.differs })));
  if (t.drafted?.length) card.append(el('span', { className: 'meta', textContent: 'AI draft in Terms Studio, not yet your words' }));
  const make = el('button', { type: 'button', textContent: 'Make an angle from this' });
  make.addEventListener('click', () => {
    // Prefills Add angle; nothing is saved until you press Add angle.
    const form = $('angle-form');
    form.reset();
    if ($('brand-switch').value) form.elements.brandId.value = $('brand-switch').value;
    form.elements.title.value = t.name;
    form.elements.hook.value = (t.about.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? t.about).slice(0, 200);
    form.elements.story.value = t.bestDescribes;
    location.hash = '#angles';
    $('add-angle').open = true;
    form.elements.hook.focus();
  });
  card.append(el('div', { className: 'actions' }, make));
  return card;
}

function renderTerms() {
  const q = $('terms-search').value.trim().toLowerCase();
  const shown = allTerms.filter((t) => !q || `${t.name} ${t.about}`.toLowerCase().includes(q));
  $('terms-list').replaceChildren(...(shown.length
    ? shown.map(termCard)
    : [el('li', { className: 'hint', textContent: allTerms.length ? 'No terms match.' : 'No terms yet.' })]));
}

async function loadTerms() {
  const { available, terms } = await api('GET', '/api/terms');
  $('terms-off').hidden = available;
  allTerms = terms;
  renderTerms();
}

$('terms-search').addEventListener('input', renderTerms);

function chatBubble(m) {
  const li = el('li', { className: `chat-msg from-${m.from === 'margot' ? 'margot' : 'you'}` });
  li.append(el('span', { className: 'meta', textContent: m.from === 'margot' ? 'Margot' : 'You' }), el('p', { textContent: m.text }));
  if (m.from === 'margot' && m.id) {
    // Opens New pitch with her words in it. Saved, it is her labelled draft and still needs your approval.
    const use = el('button', { type: 'button', className: 'small', textContent: 'Make a pitch from this' });
    use.addEventListener('click', () => {
      const form = $('pitch-form');
      form.reset();
      form.dataset.fromChat = m.id;
      form.elements.body.value = m.text;
      if ($('brand-switch').value) form.elements.brandId.value = $('brand-switch').value;
      location.hash = '#board';
      $('new-pitch').open = true;
      form.elements.contactId.focus();
    });
    li.append(use);
  }
  return li;
}

function scrollChat() { const log = $('chat-log'); log.lastElementChild?.scrollIntoView({ block: 'end' }); }

async function loadChat() {
  const { ready, messages } = await api('GET', '/api/chat');
  $('chat-off').hidden = ready;
  $('chat-log').replaceChildren(...(messages.length
    ? messages.map(chatBubble)
    : [el('li', { className: 'hint', textContent: 'No messages yet. Say hi.' })]));
  scrollChat();
}

$('chat-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const text = form.elements.text.value.trim();
  if (!text) return;
  const button = form.querySelector('button');
  button.disabled = true;
  button.textContent = 'Margot is thinking…';
  $('chat-error').hidden = true;
  try {
    const { messages } = await api('POST', '/api/chat', { text, brandId: $('brand-switch').value });
    if ($('chat-log').querySelector('.hint')) $('chat-log').replaceChildren();
    $('chat-log').append(...messages.map(chatBubble));
    form.reset();
    scrollChat();
  } catch (err) {
    // Keep the words in the box so nothing is lost.
    $('chat-error').textContent = err.message;
    $('chat-error').hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = 'Send to Margot';
  }
});

$('chat-text').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) $('chat-form').requestSubmit();
});

const SEASON_KIND = { awareness: 'Awareness', holiday: 'Holiday or season', conference: 'Conference', awards: 'Awards', 'gift-guides': 'Gift guides', launch: 'Your launch' };
let seasonKind = '';
const confirmRemove = new Set(); // windows whose Remove was tapped once

function seasonCard(w) {
  const names = w.brandIds.map((id) => brands.find((b) => b.id === id)?.name).filter(Boolean);
  const range = w.end === w.start ? shortDay(w.start) : `${shortDay(w.start)} to ${shortDay(w.end)}`;
  const card = el('li', { className: 'pitch season' },
    el('span', { className: 'kind', textContent: [SEASON_KIND[w.kind], ...names].join(' · ') }),
    el('strong', { textContent: w.name }),
    el('span', { className: 'st', textContent: `${range} ${w.start.slice(0, 4)}` }));
  const t = today();
  const row = (label, day, step) => {
    const done = w.plan?.done?.[step];
    return el('li', { className: done || day < t ? 'passed' : '' },
      el('span', { className: 'meta' }, `${label}: `, el('b', { textContent: shortDay(day) }), done ? ' · done' : day < t ? ' · passed' : ''));
  };
  card.append(el('ul', { className: 'checklist pitch-by' },
    ...(w.deadline ? [row('Apply or enter by', w.deadline, 'deadline')] : []),
    row('Pitch print by', w.pitchBy.print, 'print'), row('Pitch podcasts by', w.pitchBy.podcast, 'podcast'), row('Pitch online by', w.pitchBy.online, 'online'),
    row('Draft your posts by', w.prepBy, 'posts')));
  card.append(w.sourceUrl ? el('span', { className: 'meta' }, safeLink(w.sourceUrl, 'Where this date comes from')) : el('span', { className: 'meta', textContent: 'No source for this date yet' }));
  if (w.notes) card.append(el('p', { className: 'meta', textContent: w.notes }));
  card.append(planBox(w));
  const remove = el('button', { type: 'button', textContent: confirmRemove.has(w.id) ? 'Yes, remove it' : 'Remove' });
  remove.addEventListener('click', async () => {
    if (!confirmRemove.has(w.id)) { confirmRemove.add(w.id); await loadSeasons(); return; }
    confirmRemove.delete(w.id);
    try { await api('DELETE', `/api/seasons/${w.id}`); await loadSeasons(); } catch (err) { showError(err.message); }
  });
  const start = (what, label) => {
    const b = el('button', { type: 'button', textContent: label });
    b.addEventListener('click', () => planFor(w, what));
    return b;
  };
  card.append(el('div', { className: 'actions' },
    start('pitch', 'Pitch'), start('work', 'Work item'), start('event', 'Event'), start('story', 'Story'), remove));
  return card;
}

// Which window plans are open, so saving one doesn't fold it shut.
const openPlan = new Set();
const DONE_LABEL = { deadline: 'Applied or entered', print: 'Pitched print', podcast: 'Pitched podcasts', online: 'Pitched online', posts: 'Posts drafted' };
const TAG_NAMES = { pitches: ['pitch', 'pitches'], work: ['work item', 'work items'], events: ['event', 'events'], stories: ['story', 'stories'] };

function planBox(w) {
  const plan = w.plan ?? { angle: '', ideas: [], done: {} };
  const box = el('details', { className: 'plan', open: openPlan.has(w.id) });
  box.addEventListener('toggle', () => (box.open ? openPlan.add(w.id) : openPlan.delete(w.id)));
  const steps = Object.keys(DONE_LABEL).filter((k) => k !== 'deadline' || w.deadline);
  const doneCount = steps.filter((k) => plan.done[k]).length;
  box.append(el('summary', { textContent: plan.angle || plan.ideas.length ? `Plan · ${doneCount} of ${steps.length} done` : 'Plan this window' }));
  const tagged = Object.entries(w.tagged ?? {}).filter(([, n]) => n).map(([k, n]) => `${n} ${TAG_NAMES[k][n === 1 ? 0 : 1]}`);
  box.append(el('p', { className: 'meta', textContent: tagged.length ? `Tied to it: ${tagged.join(', ')}` : 'Nothing tied to it yet' }));
  const angle = el('textarea', { rows: 2, value: plan.angle, placeholder: 'The angle you\'ll take for this window', ariaLabel: 'Angle' });
  const ideas = el('textarea', { rows: 3, value: plan.ideas.join('\n'), placeholder: 'One idea per line: a pitch, a talk, a post series', ariaLabel: 'Ideas' });
  const ticks = steps.map((k) => {
    const input = el('input', { type: 'checkbox', checked: plan.done[k] === true });
    input.dataset.step = k;
    return el('label', { className: 'inline' }, input, ` ${DONE_LABEL[k]}`);
  });
  const save = el('button', { type: 'button', className: 'primary', textContent: 'Save plan' });
  save.addEventListener('click', async () => {
    const done = Object.fromEntries(ticks.map((l) => [l.firstChild.dataset.step, l.firstChild.checked]));
    try {
      await api('PATCH', `/api/seasons/${w.id}`, { plan: { angle: angle.value, ideas: ideas.value.split('\n'), done } });
      await loadSeasons();
      await loadOverview();
    } catch (err) { showError(err.message); }
  });
  if ((w.margotIdeas ?? []).length) {
    box.append(el('p', { className: 'kind', textContent: 'From Margot' }), el('ul', { className: 'margot-ideas' }, ...w.margotIdeas.map((idea) => {
      const add = el('button', { type: 'button', className: 'link', textContent: 'Add to my ideas' });
      add.addEventListener('click', () => { if (!ideas.value.split('\n').includes(idea)) ideas.value = [ideas.value.trim(), idea].filter(Boolean).join('\n'); });
      return el('li', { className: 'meta' }, `${idea} `, add);
    })));
  }
  box.append(el('label', {}, 'Angle ', angle), el('label', {}, 'Ideas ', ideas),
    el('div', { className: 'done-steps', role: 'group', ariaLabel: 'Done' }, ...ticks), save);
  return box;
}

// Starting something for a window: open its form with the window attached and the brand filled in.
const PLAN_TARGETS = {
  pitch: { form: 'pitch-form', details: 'new-pitch', view: 'board', title: 'subject' },
  work: { form: 'work-form', details: 'add-work', view: 'work', title: 'title' },
  event: { form: 'event-form', details: 'add-event', view: 'events', title: 'title' },
  story: { form: 'story-form', details: 'add-story', view: 'stories', title: 'title' },
};

function clearSeason(form) {
  form.elements.seasonId.value = '';
  form.querySelector('.season-tag').hidden = true;
}

function planFor(w, what) {
  const t = PLAN_TARGETS[what];
  const form = $(t.form);
  form.reset();
  if (what === 'pitch') delete form.dataset.fromChat;
  form.elements.seasonId.value = w.seasonId ?? w.id;
  const tag = form.querySelector('.season-tag');
  tag.textContent = `For ${w.name} (${shortDay(w.start)} ${w.start.slice(0, 4)}). `;
  const forget = el('button', { type: 'button', className: 'link', textContent: 'Not for this window' });
  forget.addEventListener('click', () => clearSeason(form));
  tag.append(forget);
  tag.hidden = false;
  form.elements[t.title].value = `${w.name}: `;
  const brandId = w.brandIds?.[0];
  if (brandId && [...form.elements.brandId.options].some((o) => o.value === brandId)) {
    form.elements.brandId.value = brandId;
    form.elements.brandId.dispatchEvent(new Event('change'));
  }
  if (what === 'event') form.elements.date.value = w.start;
  location.hash = `#${t.view}`;
  $(t.details).open = true;
  form.elements[t.title].focus();
}

const AHEAD_LABEL = { deadline: 'Apply or enter by', print: 'Pitch print by', podcast: 'Pitch podcasts by', online: 'Pitch online by', posts: 'Draft your posts by' };

function aheadCard(i) {
  const days = Math.round((Date.parse(i.by) - Date.parse(today())) / 86400000);
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  const card = el('li', { className: 'pitch ahead' },
    el('span', { className: 'kind', textContent: `${SEASON_KIND[i.kind]} · ${i.name} · ${shortDay(i.start)}` }),
    el('strong', { textContent: `${AHEAD_LABEL[i.what]} ${shortDay(i.by)}` }),
    el('span', { className: 'meta', textContent: when }));
  const act = (label, what) => {
    const b = el('button', { type: 'button', textContent: label });
    b.addEventListener('click', () => planFor(i, what));
    return b;
  };
  const actions = el('div', { className: 'actions' });
  if (i.what === 'posts') actions.append(el('a', { className: 'button', href: publishingDeskUrl(), textContent: 'Draft in Publishing Desk' }), act('Story', 'story'));
  else if (i.what === 'deadline') actions.append(act('Work item', 'work'), act('Event', 'event'));
  else actions.append(act('Start a pitch', 'pitch'), act('Story', 'story'));
  const done = el('button', { type: 'button', textContent: 'Done' });
  done.addEventListener('click', async () => {
    try { await api('PATCH', `/api/seasons/${i.seasonId}`, { plan: { done: { [i.what]: true } } }); await loadToday(); } catch (err) { showError(err.message); }
  });
  actions.append(done);
  card.append(actions);
  return card;
}

// One of Margot's windows, waiting for your yes. It joins Seasons (and Publishing Desk) only once accepted.
function suggestionCard(w) {
  const names = w.brandIds.map((id) => brands.find((b) => b.id === id)?.name).filter(Boolean);
  const range = w.end === w.start ? shortDay(w.start) : `${shortDay(w.start)} to ${shortDay(w.end)}`;
  const card = el('li', { className: 'pitch season suggested' },
    el('span', { className: 'kind', textContent: ['Suggested by Margot', SEASON_KIND[w.kind], ...names].join(' · ') }),
    el('strong', { textContent: w.name }),
    el('span', { className: 'st', textContent: `${range} ${w.start.slice(0, 4)}` }));
  if (w.deadline) card.append(el('span', { className: 'meta', textContent: `Apply or enter by ${shortDay(w.deadline)}` }));
  if (w.notes) card.append(el('p', { className: 'meta', textContent: w.notes }));
  card.append(el('span', { className: 'meta' }, safeLink(w.sourceUrl, 'Where this date comes from')));
  const decide = (label, what, primary) => {
    const b = el('button', { type: 'button', className: primary ? 'primary' : '', textContent: label });
    b.addEventListener('click', async () => {
      try { await api('POST', `/api/seasons/${w.id}/${what}`); await loadSeasons(); await loadToday(); } catch (err) { showError(err.message); }
    });
    return b;
  };
  card.append(el('div', { className: 'actions' }, decide('Add to Seasons', 'accept', true), decide('Not for me', 'dismiss')));
  return card;
}

async function loadSeasons() {
  const brandId = $('brand-switch').value;
  const q = new URLSearchParams({ from: today() });
  if (brandId) q.set('brand', brandId);
  const [all, lead, suggested] = await Promise.all([api('GET', `/api/seasons?${q}`), api('GET', '/api/lead-times'), api('GET', `/api/seasons?status=suggested&from=${today()}`)]);
  $('season-suggested').hidden = !suggested.length;
  $('season-suggestions').replaceChildren(...suggested.map(suggestionCard));
  $('season-filters').replaceChildren(...[['', 'Coming up'], ...Object.entries(SEASON_KIND)].map(([key, label]) => {
    const chip = el('button', { type: 'button', className: key === seasonKind ? 'on' : '', textContent: label });
    chip.addEventListener('click', () => { seasonKind = key; loadSeasons().catch((err) => showError(err.message)); });
    return chip;
  }));
  const shown = all.filter((w) => !seasonKind || w.kind === seasonKind);
  const months = new Map();
  for (const w of shown) {
    const key = w.start.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(w);
  }
  const monthName = (key) => new Date(`${key}-01T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('season-list').replaceChildren(...(shown.length
    ? [...months].flatMap(([key, list]) => [el('h3', { className: 'today-head', textContent: monthName(key) }), el('ul', { className: 'work-list' }, ...list.map(seasonCard))])
    : [el('p', { className: 'hint', textContent: 'No windows coming up yet. Add an awareness month, a conference or your own launch below.' })]));
  const boxes = $('season-brands');
  const ticked = new Set([...boxes.querySelectorAll('input:checked')].map((b) => b.value));
  boxes.replaceChildren(el('span', { className: 'meta', textContent: 'Fits these brands' }), ...brands.map((b) => el('label', { className: 'inline' },
    el('input', { type: 'checkbox', name: 'brandIds', value: b.id, checked: ticked.has(b.id) || b.id === brandId }), ` ${b.name}`)));
  const f = $('lead-form').elements;
  for (const k of ['printMonths', 'podcastWeeks', 'onlineWeeks', 'postsWeeks']) if (document.activeElement !== f[k]) f[k].value = lead[k];
}

$('season-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/seasons', {
      name: f.get('name'), start: f.get('start'), end: f.get('end'), kind: f.get('kind'), deadline: f.get('deadline'),
      sourceUrl: f.get('sourceUrl'), brandIds: f.getAll('brandIds'), notes: f.get('notes'),
    });
    form.reset();
    $('add-season').open = false;
    await loadSeasons();
  } catch (err) { showError(err.message); }
});

$('lead-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = new FormData(event.target);
  try {
    await api('PUT', '/api/lead-times', Object.fromEntries(['printMonths', 'podcastWeeks', 'onlineWeeks', 'postsWeeks'].map((k) => [k, Number(f.get(k))])));
    await loadSeasons();
  } catch (err) { showError(err.message); }
});

function statTile(label, value, note) {
  return el('div', { className: 'stat' }, el('span', { className: 'stat-value', textContent: value }), el('span', { className: 'stat-label', textContent: label }),
    ...(note ? [el('span', { className: 'meta', textContent: note })] : []));
}

// One series, one hue: bar length is the count, and the count is always written beside it.
function barList(title, rows) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return el('div', { className: 'bars' }, el('h4', { textContent: title }),
    ...(rows.length ? rows.map((r) => el('div', { className: 'bar-row', title: `${cap(r.label)}: ${r.count}` },
      el('span', { className: 'bar-label', textContent: cap(r.label) }),
      el('span', { className: 'bar-track' }, el('span', { className: 'bar-fill', style: `width: ${(r.count / max) * 100}%` })),
      el('span', { className: 'bar-count', textContent: String(r.count) })))
      : [el('p', { className: 'hint', textContent: 'Nothing logged yet.' })]));
}

async function loadInsights() {
  const brandId = $('brand-switch').value;
  const i = await api('GET', `/api/insights${brandId ? `?brand=${encodeURIComponent(brandId)}` : ''}`);
  $('insights-empty').replaceChildren(...i.empty.map((line) => el('li', { className: 'hint', textContent: line })));
  const rate = (n) => (n === null ? 'n/a' : `${n}%`);
  $('insights-funnel').replaceChildren(
    statTile('Pitches out', String(i.funnel.pitched)),
    statTile('Got a reply', String(i.funnel.replied), `${rate(i.funnel.replyRate)} reply rate`),
    statTile('Booked', String(i.funnel.booked), `${rate(i.funnel.bookRate)} of pitches`),
    statTile('Events done', String(i.events.done), `${i.events.upcoming} upcoming`));
  $('insights-coverage').replaceChildren(barList('By brand', i.coverageByBrand), barList('By type', i.coverageByType));
  // Sentiment is a small table, not a chart: four quarters, three counts, read across.
  $('insights-mentions').replaceChildren(el('table', { className: 'insights-table' },
    el('thead', {}, el('tr', {}, ...['Quarter', 'Positive', 'Neutral', 'Negative'].map((h) => el('th', { textContent: h, scope: 'col' })))),
    el('tbody', {}, ...i.mentionsByQuarter.map((q) => el('tr', {},
      el('th', { scope: 'row', textContent: q.quarter }),
      ...['positive', 'neutral', 'negative'].map((k) => el('td', { textContent: String(q[k]) })))))));
  fillList('insights-objectives', i.objectives.map((o) => el('li', { className: `pitch objective${o.daysLeft !== null && o.daysLeft < 0 ? ' past' : ''}` },
    el('span', { className: 'kind', textContent: o.brand }),
    el('strong', { textContent: o.text }),
    el('span', { className: 'st', textContent: o.by ? `${shortDay(o.by)} ${o.by.slice(0, 4)} · ${o.state}` : o.state }))), 'No objectives yet.');
}

const EVENT_STATE = { upcoming: 'Upcoming', done: 'Done', cancelled: 'Cancelled' };
const openPrep = new Set(); // events whose checklist you have open, kept open across redraws

function eventCard(e) {
  const brand = brands.find((b) => b.id === e.brandId);
  const card = el('li', { className: `pitch event ${e.state ?? ''}` },
    el('span', { className: 'kind', textContent: [cap(e.role), brand?.name, e.place].filter(Boolean).join(' · ') }),
    el('strong', {}, e.url ? safeLink(e.url, e.title) : e.title),
    el('span', { className: 'st', textContent: `${shortDay(e.date)} ${e.date.slice(0, 4)}${e.state ? ` · ${EVENT_STATE[e.state]}` : ''}` }));
  if (e.notes) card.append(el('p', { className: 'meta', textContent: e.notes }));
  if (e.state === 'upcoming' || !e.state) {
    const done = e.checklist.filter((c) => c.done).length;
    const prep = el('details', { open: openPrep.has(e.id) });
    prep.addEventListener('toggle', () => { if (prep.open) openPrep.add(e.id); else openPrep.delete(e.id); });
    card.append(prep);
    prep.append(el('summary', { textContent: `Prep ${done} of ${e.checklist.length}` }),
      el('ul', { className: 'checklist' }, ...e.checklist.map((c, i) => {
        const box = el('input', { type: 'checkbox', checked: c.done });
        box.addEventListener('change', async () => {
          const checklist = e.checklist.map((x, j) => ({ text: x.text, done: j === i ? box.checked : x.done }));
          try { await api('PATCH', `/api/events/${e.id}`, { checklist }); await loadEvents(); } catch (err) { showError(err.message); }
        });
        return el('li', {}, el('label', { className: 'inline' }, box, ` ${c.text}`));
      })));
  }
  const actions = el('div', { className: 'actions' });
  if (e.state === 'done' && !e.followedUpAt) {
    const followed = el('button', { type: 'button', textContent: `Followed up${e.followUpOn ? ` (due ${shortDay(e.followUpOn)})` : ''}` });
    followed.addEventListener('click', async () => {
      try { await api('POST', `/api/events/${e.id}/followed-up`); await loadEvents(); await loadToday(); await loadOverview(); } catch (err) { showError(err.message); }
    });
    actions.append(followed);
  }
  if (e.state === 'upcoming') {
    const cancel = el('button', { type: 'button', textContent: 'Mark cancelled' });
    cancel.addEventListener('click', async () => {
      try { await api('PATCH', `/api/events/${e.id}`, { status: 'cancelled' }); await loadEvents(); await loadOverview(); } catch (err) { showError(err.message); }
    });
    actions.append(cancel);
  }
  if (actions.children.length) card.append(actions);
  return card;
}

async function loadEvents() {
  const brandId = $('brand-switch').value;
  const items = await api('GET', `/api/events${brandId ? `?brand=${encodeURIComponent(brandId)}` : ''}`);
  $('event-list').replaceChildren(...(items.length ? items.map(eventCard) : [el('li', { className: 'hint', textContent: 'No events yet. A speaking find from Margot can become one.' })]));
  const f = $('event-form').elements;
  const keep = f.brandId.value || brandId;
  f.brandId.replaceChildren(el('option', { value: '', textContent: 'No brand' }), ...brands.map((b) => el('option', { value: b.id, textContent: b.name })));
  f.brandId.value = keep;
}

// Fills the event form from one of Margot's finds. Nothing is saved until you add it.
function startEvent(o) {
  const form = $('event-form');
  form.reset();
  form.elements.title.value = o.title;
  if (/^https:\/\//.test(o.sourceUrl ?? '')) form.elements.url.value = o.sourceUrl;
  if (o.brandId) form.elements.brandId.value = o.brandId;
  form.elements.role.value = 'speaker';
  $('event-from-find').textContent = `From Margot's find. Add the event's own date${o.deadline ? ` (the find's deadline is ${shortDay(o.deadline)})` : ''}.`;
  $('event-from-find').hidden = false;
  $('add-event').open = true;
  location.hash = '#events';
}

$('event-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/events', { title: f.get('title'), date: f.get('date'), role: f.get('role'), place: f.get('place'), url: f.get('url'), brandId: f.get('brandId'), notes: f.get('notes'), seasonId: f.get('seasonId') });
    form.reset();
    clearSeason(form);
    $('event-from-find').hidden = true;
    $('add-event').open = false;
    await loadEvents();
    await loadToday();
    await loadOverview();
  } catch (err) { showError(err.message); }
});

// Publishing Desk runs beside PR Desk on the Mini: tailnet 8453 -> 8452, local 5195 -> 5194.
function publishingDeskUrl() {
  const port = { 8453: 8452, 5195: 5194 }[location.port] ?? 8452;
  return `${location.protocol}//${location.hostname}:${port}/`;
}

function storyCard(s) {
  const brand = brands.find((b) => b.id === s.brandId);
  const angle = angles.find((a) => a.id === s.angleId);
  const card = el('li', { className: 'pitch story' },
    el('span', { className: 'kind', textContent: [brand?.name ?? 'No brand', angle?.title].filter(Boolean).join(' · ') }),
    el('strong', { textContent: s.title }),
    el('p', { className: 'story-text', textContent: s.story }));
  if (s.terms.length) card.append(el('span', { className: 'meta', textContent: `Uses your term: ${s.terms.join(', ')}` }));
  if (brand?.status === 'live') {
    const box = el('input', { type: 'checkbox', checked: s.inDeck });
    box.addEventListener('change', async () => {
      try { await api('PATCH', `/api/stories/${s.id}`, { inDeck: box.checked }); await loadStories(); await loadOverview(); await loadDeck(); } catch (err) { showError(err.message); }
    });
    card.append(el('label', { className: 'inline meta' }, box, ` In the ${brand.name} deck`));
  }
  return card;
}

async function loadStories() {
  const brandId = $('brand-switch').value;
  const items = await api('GET', `/api/stories${brandId ? `?brand=${encodeURIComponent(brandId)}` : ''}`);
  $('story-list').replaceChildren(...(items.length ? items.map(storyCard) : [el('li', { className: 'hint', textContent: 'No stories yet. Start with one you tell often.' })]));
  $('publishing-desk-link').href = publishingDeskUrl();
  const f = $('story-form').elements;
  const keep = f.brandId.value || brandId;
  f.brandId.replaceChildren(el('option', { value: '', textContent: 'No brand' }), ...brands.map((b) => el('option', { value: b.id, textContent: b.name })));
  f.brandId.value = keep;
  renderStoryAngles();
}

function renderStoryAngles() {
  const f = $('story-form').elements;
  const keep = f.angleId.value;
  f.angleId.replaceChildren(el('option', { value: '', textContent: 'No angle' }),
    ...angles.filter((a) => a.brandId === f.brandId.value).map((a) => el('option', { value: a.id, textContent: a.title })));
  if ([...f.angleId.options].some((o) => o.value === keep)) f.angleId.value = keep;
}

$('story-form').elements.brandId.addEventListener('change', renderStoryAngles);

$('story-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/stories', { title: f.get('title'), story: f.get('story'), brandId: f.get('brandId'), angleId: f.get('angleId'), terms: split(f.get('terms')), seasonId: f.get('seasonId') });
    form.reset();
    clearSeason(form);
    $('add-story').open = false;
    await loadStories();
    await loadOverview();
  } catch (err) { showError(err.message); }
});

const FEEL = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative' };

function mentionCard(m) {
  const brand = brands.find((b) => b.id === m.brandId);
  const card = el('li', { className: `pitch mention ${m.sentiment}` },
    el('span', { className: 'kind', textContent: [FEEL[m.sentiment], m.outlet, brand?.name, shortDay(m.on)].filter(Boolean).join(' · ') }),
    el('strong', {}, safeLink(m.url, m.title)));
  if (m.filedBy === 'margot') card.append(el('span', { className: 'by-margot', textContent: m.status === 'new' ? 'Found by Margot · new' : 'Found by Margot' }));
  if (m.note) card.append(el('p', { className: 'meta', textContent: m.note }));
  const feel = el('select', { ariaLabel: 'How it read' }, ...Object.entries(FEEL).map(([v, label]) => el('option', { value: v, textContent: label, selected: v === m.sentiment })));
  feel.addEventListener('change', async () => {
    try { await api('PATCH', `/api/mentions/${m.id}`, { sentiment: feel.value, status: 'seen' }); await loadMentions(); await loadOverview(); } catch (err) { showError(err.message); }
  });
  const actions = el('div', { className: 'actions' }, el('label', { className: 'meta' }, 'How it read ', feel));
  if (m.status === 'new') {
    const seen = el('button', { type: 'button', textContent: 'Seen' });
    seen.addEventListener('click', async () => {
      try { await api('PATCH', `/api/mentions/${m.id}`, { status: 'seen' }); await loadMentions(); await loadOverview(); } catch (err) { showError(err.message); }
    });
    actions.append(seen);
  }
  if (m.sentiment === 'negative') {
    // Offers the Crisis room with the name filled in; you still decide whether to start it.
    const crisis = el('button', { type: 'button', textContent: 'Open the Crisis room' });
    crisis.addEventListener('click', () => {
      const start = $('crisis-start-form').elements;
      if (!start.title.value) start.title.value = m.title;
      if (m.brandId) start.brandId.value = m.brandId;
      location.hash = '#crisis';
    });
    actions.append(crisis);
  }
  card.append(actions);
  return card;
}

async function loadMentions() {
  const brandId = $('brand-switch').value;
  const [{ mentions, reputation: r }, watch] = await Promise.all([
    api('GET', `/api/mentions${brandId ? `?brand=${encodeURIComponent(brandId)}` : ''}`), api('GET', '/api/mentions/watch')]);
  const counts = `${r.counts.positive} positive · ${r.counts.neutral} neutral · ${r.counts.negative} negative`;
  const form = el('form', { id: 'check-form' },
    el('label', {}, `How do things stand this quarter? `, el('textarea', { name: 'notes', rows: 2 })),
    el('button', { type: 'submit', textContent: 'Save the check' }));
  $('reputation-check').replaceChildren(
    el('h2', { textContent: `Reputation check, ${r.quarter}` }),
    el('p', { textContent: `This quarter: ${counts}` }),
    el('p', { className: r.checkDue ? 'warn' : 'meta', textContent: r.checkDue ? 'Your quarterly check is due.' : `Checked ${shortDay(r.lastCheck.at.slice(0, 10))}${r.lastCheck.notes ? `: ${r.lastCheck.notes}` : ''}` }),
    ...(r.checkDue ? [form] : []));
  $('mention-list').replaceChildren(...(mentions.length ? mentions.map(mentionCard) : [el('li', { className: 'hint', textContent: 'No mentions logged yet.' })]));
  const f = $('mention-form').elements;
  const keep = f.brandId.value || brandId;
  f.brandId.replaceChildren(el('option', { value: '', textContent: 'No brand' }), ...brands.map((b) => el('option', { value: b.id, textContent: b.name })));
  f.brandId.value = keep;
  const names = $('watch-form').elements.names;
  if (document.activeElement !== names) names.value = watch.names.join('\n');
}

$('mention-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  try {
    await api('POST', '/api/mentions', { url: f.get('url'), title: f.get('title'), outlet: f.get('outlet'), sentiment: f.get('sentiment'), brandId: f.get('brandId'), on: f.get('on') || undefined, note: f.get('note') });
    form.reset();
    $('add-mention').open = false;
    await loadMentions();
    await loadOverview();
  } catch (err) { showError(err.message); }
});

$('watch-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await api('PUT', '/api/mentions/watch', { names: new FormData(event.target).get('names').split('\n') });
    await loadMentions();
  } catch (err) { showError(err.message); }
});

// The check form is redrawn with the card, so its submit is caught here once.
$('reputation-check').addEventListener('submit', async (event) => {
  if (event.target.id !== 'check-form') return;
  event.preventDefault();
  try {
    await api('POST', '/api/mentions/check', { notes: new FormData(event.target).get('notes') });
    await loadMentions();
    await loadOverview();
  } catch (err) { showError(err.message); }
});

const VIEWS = ['overview', 'today', 'strategy', 'stories', 'seasons', 'work', 'events', 'board', 'contacts', 'angles', 'coverage', 'deck', 'mentions', 'crisis', 'insights', 'terms', 'margot'];
function showView() {
  const hash = location.hash.slice(1);
  const view = VIEWS.includes(hash) ? hash : 'today';
  for (const section of document.querySelectorAll('main > section[data-view]')) section.hidden = section.dataset.view !== view;
  for (const a of document.querySelectorAll('#sidebar nav a')) a.classList.toggle('on', a.dataset.view === view);
}
window.addEventListener('hashchange', showView);
$('new-pitch-link').addEventListener('click', () => { delete $('pitch-form').dataset.fromChat; $('new-pitch').open = true; });
showView();
load();
