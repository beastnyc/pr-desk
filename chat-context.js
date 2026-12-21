import { InputError } from './errors.js';
import { addMargotDraft } from './pitches.js';
import { openOpportunities } from './opportunities.js';

const MAX = 12000;
const STATUSES = ['idea', 'draft', 'ready', 'sent', 'replied', 'booked'];

// What Margot is told about the desk with each chat message. Contact names and
// addresses are left out on purpose: she doesn't need them to talk strategy.
export function chatContext(data, { brandId, today, terms = [] } = {}) {
  const brand = brandId ? data.brands.find((b) => b.id === brandId) : null;
  const lines = [];
  const brands = brand ? [brand] : data.brands;
  if (!brands.length) lines.push('PR Desk has no brands yet.');
  for (const b of brands) {
    lines.push(`Brand: ${b.name} (${b.kind}, ${b.status})${b.url ? ` ${b.url}` : ''}`);
    if (b.oneLine) lines.push(`One line: ${b.oneLine}`);
    if (brand && b.bio) lines.push(`Bio: ${b.bio}`);
    const st = brand ? data.strategies?.[b.id] : null;
    if (st) {
      if (st.positioning) lines.push(`Positioning: ${st.positioning}`);
      if (st.coreMessage) lines.push(`Core message: ${st.coreMessage}`);
      if (st.audiences?.length) lines.push(`Audiences: ${st.audiences.map((a) => (a.wants ? `${a.name} (${a.wants})` : a.name)).join('; ')}`);
      if (st.objectives?.length) lines.push(`Objectives: ${st.objectives.map((o) => (o.by ? `${o.text} (by ${o.by})` : o.text)).join('; ')}`);
      if (st.say?.length || st.avoid?.length) lines.push(`Words to use: ${(st.say ?? []).join(', ') || 'none'} · Words to avoid: ${(st.avoid ?? []).join(', ') || 'none'}`);
    }
    const angles = data.angles.filter((a) => a.brandId === b.id);
    if (angles.length) lines.push('Angles:', ...angles.map((a) => `- ${a.title}${a.hook ? `: ${a.hook}` : ''}`));
  }
  const finds = openOpportunities(data, { today, brandId: brand?.id }).slice(0, 5);
  if (finds.length) {
    lines.push('Open finds:', ...finds.map((o) => `- ${o.title}${o.outlet ? ` (${o.outlet})` : ''}${o.deadline ? `, due ${o.deadline}` : ''}${o.sourceUrl ? ` ${o.sourceUrl}` : ''}`));
  }
  const pitches = data.pitches.filter((p) => !brand || p.brandId === brand.id);
  const counts = STATUSES.map((s) => [s, pitches.filter((p) => p.status === s).length]).filter(([, n]) => n);
  lines.push(`Pitches: ${counts.length ? counts.map(([s, n]) => `${n} ${s}`).join(', ') : 'none yet'}`);
  if (terms.length) {
    // Her research: names plus one line, to build ideas from. Unpublished, so never shared as-is.
    const first = (t) => (t.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? t).slice(0, 90);
    lines.push('Your research terms (unpublished; Terms Studio. Use them to shape ideas; never publish their text without Bianca\'s OK, and the descriptions are drafts, not her words):',
      ...terms.map((t) => `- ${t.name}${t.kind ? ` (${t.kind})` : ''}${t.about ? `: ${first(t.about)}` : ''}`));
  }
  const out = `What PR Desk shows right now:\n${lines.join('\n')}`;
  return out.length > MAX ? `${out.slice(0, MAX - 20)}\n(more not shown)` : out;
}

// Turn one of Margot's chat replies into her labelled draft. It still needs Bianca's approval.
export function pitchFromChat(data, messages, body = {}, opts = {}) {
  const msg = body.messageId ? messages.find((m) => m.id === body.messageId) : null;
  if (!msg) throw new InputError(404, 'That chat message is gone');
  if (msg.from !== 'margot') throw new InputError(400, 'Only Margot\'s replies can become her drafts');
  const { messageId, ...fields } = body;
  return addMargotDraft(data, { ...fields, body: typeof fields.body === 'string' && fields.body.trim() ? fields.body : msg.text, note: 'From chat' }, opts);
}
