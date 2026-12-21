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

async function load() {
  showError('');
  try {
    const contacts = await api('GET', '/api/contacts');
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
    await load();
  } catch (err) { showError(err.message); }
});

load();
