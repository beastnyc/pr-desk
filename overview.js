// The 15 parts of PR, each with a one-line status from what PR Desk holds.
// Parts not built yet say what's coming, so the Overview is honest about gaps.
export const COMPONENTS = [
  { n: 1, key: 'strategy', name: 'Strategic communications', view: 'strategy' },
  { n: 2, key: 'positioning', name: 'Brand positioning', view: 'angles' },
  { n: 3, key: 'media', name: 'Media relations', view: 'board' },
  { n: 4, key: 'publicity', name: 'Publicity', view: 'today' },
  { n: 5, key: 'reputation', name: 'Reputation management', coming: 'a mentions log and a quarterly reputation check' },
  { n: 6, key: 'thought', name: 'Thought leadership', view: 'terms' },
  { n: 7, key: 'content', name: 'Content and storytelling', coming: 'a story bank of your stories, tagged to brands and angles' },
  { n: 8, key: 'digital', name: 'Digital and social PR', coming: 'campaigns, with a link to Publishing Desk' },
  { n: 9, key: 'creators', name: 'Influencer and creator relations', coming: 'creators as contacts, and collaborations' },
  { n: 10, key: 'community', name: 'Community relations', coming: 'community partners and initiatives' },
  { n: 11, key: 'crisis', name: 'Crisis communications', view: 'crisis' },
  { n: 12, key: 'public', name: 'Public affairs', coming: 'policymakers and institutions, and advocacy' },
  { n: 13, key: 'internal', name: 'Internal communications', coming: 'your team, and team updates' },
  { n: 14, key: 'events', name: 'Events and experiential PR', coming: 'events with dates, prep and follow-ups' },
  { n: 15, key: 'measure', name: 'Research, measurement and evaluation', view: 'coverage' },
];

const PITCHED = new Set(['sent', 'replied', 'booked', 'declined', 'no-reply']);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function overviewOf(data, { today, brandId, termsCount = 0 } = {}) {
  const mine = (list) => (list ?? []).filter((x) => !brandId || x.brandId === brandId);
  const pitches = mine(data.pitches);
  const crisis = (data.crises ?? []).find((c) => c.status === 'open');
  const out = pitches.filter((p) => p.status === 'sent');
  const due = crisis ? [] : out.filter((p) => p.followUpOn && p.followUpOn <= today);
  const pitched = pitches.filter((p) => PITCHED.has(p.status));
  const booked = pitches.filter((p) => p.status === 'booked');
  const brands = (data.brands ?? []).filter((b) => !brandId || b.id === brandId);
  const finds = mine(data.opportunities).filter((o) => o.status === 'new');
  const coverage = mine(data.coverage);
  const ready = (data.statements ?? []).filter((s) => s.approvedFingerprint).length;

  const strategies = data.strategies ?? {};
  const written = (b) => { const x = strategies[b.id]; return x && (x.objectives?.length || x.audiences?.length || x.coreMessage || x.positioning); };
  const one = brandId ? strategies[brandId] : null;
  const strategy = brandId
    ? (one && written({ id: brandId })
      ? [count(one.objectives?.length ?? 0, 'objective'), count(one.audiences?.length ?? 0, 'audience'), one.coreMessage ? 'core message set' : 'no core message yet'].join(' · ')
      : 'Not written yet')
    : `${brands.filter(written).length} of ${count(brands.length, 'brand')} ${brands.filter(written).length === 1 ? 'has' : 'have'} a strategy`;
  const positioned = brands.filter((b) => strategies[b.id]?.positioning).length;
  const live = {
    strategy,
    positioning: `${count(brands.length, 'brand')} · ${count(mine(data.angles).length, 'angle')} · ${brandId ? (positioned ? 'positioning set' : 'positioning not set') : `positioning ${positioned} of ${brands.length}`}`,
    media: `${count((data.contacts ?? []).length, 'contact')} · ${count(out.length, 'pitch out', 'pitches out')} · ${count(due.length, 'follow-up due', 'follow-ups due')}`,
    publicity: `${count(finds.length, 'open find from Margot', 'open finds from Margot')} · ${booked.length} booked`,
    thought: `${count(termsCount, 'research term')} to build on`,
    crisis: crisis ? `Open now: ${crisis.title}` : `No crisis open · ${count(ready, 'approved statement')} ready`,
    measure: `${count(coverage.length, 'piece of coverage', 'pieces of coverage')} · ${booked.length} of ${count(pitched.length, 'pitch out', 'pitches out')} got a yes`,
  };

  return COMPONENTS.map(({ n, key, name, view, coming }) => (view
    ? { n, key, name, state: 'live', view, summary: live[key], alert: key === 'crisis' && Boolean(crisis) }
    : { n, key, name, state: 'coming', view: null, summary: `Coming next: ${coming}`, alert: false }));
}
