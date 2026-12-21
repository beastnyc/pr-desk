const $ = (id) => document.getElementById(id);
const ROLE = { journalist: 'Journalist', 'podcast host': 'Podcast host', editor: 'Editor', newsletter: 'Newsletter', event: 'Event' };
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
let contacts = [];
let angles = [];

async function move(id, status, sentOn) {
  const body = { status };
  if (sentOn) body.sentOn = sentOn;
  try { await api('POST', `/api/pitches/${id}/status`, body); await load(); } catch (err) { showError(err.message); }
}

function pitchCard(p) {
  const who = p.contact ? [p.contact.name, p.contact.outlet].filter(Boolean).join(' · ') : 'Unknown contact';
  const card = el('li', { className: `pitch ${p.status}` },
    el('span', { className: 'kind', textContent: p.project }),
    el('strong', { textContent: p.subject || '(no subject yet)' }),
    el('span', { className: 'meta', textContent: who + (p.angle ? ` · ${p.angle}` : '') }),
  );
  if (p.sentAt) card.append(el('span', { className: 'meta', textContent: `Sent ${p.sentAt.slice(0, 10)}` }));
  if (p.body) card.append(el('details', {}, el('summary', { textContent: 'Read pitch' }), el('p', { className: 'pitch-body', textContent: p.body })));
  const row = el('div', { className: 'actions' });
  if (p.mailto && ['draft', 'ready'].includes(p.status)) row.append(el('a', { className: 'button', href: p.mailto, textContent: 'Open in Mail' }));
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
  const project = $('project-filter').value;
  const board = await api('GET', '/api/board' + (project ? `?project=${encodeURIComponent(project)}` : ''));
  const keep = project;
  $('project-filter').replaceChildren(el('option', { value: '', textContent: 'All projects' }),
    ...board.projects.map((name) => el('option', { value: name, textContent: name })));
  $('project-filter').value = keep;
  const columns = Object.entries(board.columns).filter(([, list]) => list.length);
  $('board').replaceChildren(...(columns.length
    ? columns.map(([status, list]) => el('section', { className: 'column' },
      el('h3', { textContent: `${STATUS[status]} (${list.length})` }),
      el('ul', {}, ...list.map(pitchCard))))
    : [el('p', { className: 'hint', textContent: 'No pitches yet. Start one below.' })]));
}

function renderAngles() {
  $('angle-list').replaceChildren(...angles.map((a) => el('li', { className: 'contact' },
    el('span', { className: 'kind', textContent: a.project }),
    el('strong', { textContent: a.title }),
    ...(a.hook ? [el('span', { className: 'meta', textContent: a.hook })] : []))));
  const select = $('pitch-form').elements.angleId;
  const keep = select.value;
  select.replaceChildren(el('option', { value: '', textContent: 'No angle yet' }),
    ...angles.map((a) => el('option', { value: a.id, textContent: `${a.project}: ${a.title}` })));
  select.value = keep;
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
    [contacts, angles] = await Promise.all([api('GET', '/api/contacts'), api('GET', '/api/angles')]);
    renderContactPicker();
    renderAngles();
    await loadBoard();
    $('contact-list').replaceChildren(...(contacts.length
      ? contacts.map(contactCard)
      : [el('li', { className: 'hint', textContent: 'No contacts yet.' })]));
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
    await $('project-filter').addEventListener('change', () => loadBoard().catch((err) => showError(err.message)));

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
    await api('POST', '/api/pitches', {
      contactId: f.get('contactId'), project: f.get('project'), angleId: f.get('angleId'),
      subject: f.get('subject'), body: f.get('body'),
    });
    form.reset();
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
      project: f.get('project'), title: f.get('title'), hook: f.get('hook'), story: f.get('story'),
      proofPoints: split(f.get('proofPoints')),
    });
    form.reset();
    await load();
  } catch (err) { showError(err.message); }
});

function showTab() {
  const tab = location.hash === '#contacts' ? 'contacts' : 'pitches';
  $('pitches').hidden = tab !== 'pitches';
  $('contacts').hidden = tab !== 'contacts';
  for (const a of document.querySelectorAll('.tabs a')) a.classList.toggle('active', a.hash === `#${tab}`);
}
window.addEventListener('hashchange', showTab);
showTab();
load();
  } catch (err) { showError(err.message); }
});

$('project-filter').addEventListener('change', () => loadBoard().catch((err) => showError(err.message)));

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
    await api('POST', '/api/pitches', {
      contactId: f.get('contactId'), project: f.get('project'), angleId: f.get('angleId'),
      subject: f.get('subject'), body: f.get('body'),
    });
    form.reset();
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
      project: f.get('project'), title: f.get('title'), hook: f.get('hook'), story: f.get('story'),
      proofPoints: split(f.get('proofPoints')),
    });
    form.reset();
    await load();
  } catch (err) { showError(err.message); }
});

function showTab() {
  const tab = location.hash === '#contacts' ? 'contacts' : 'pitches';
  $('pitches').hidden = tab !== 'pitches';
  $('contacts').hidden = tab !== 'contacts';
  for (const a of document.querySelectorAll('.tabs a')) a.classList.toggle('active', a.hash === `#${tab}`);
}
window.addEventListener('hashchange', showTab);
showTab();
load();
