import { contactGroup } from './contacts.js';
import { reputationOf } from './mentions.js';
import { eventFollowUpsDue, listEvents } from './events.js';
import { isPlanned, listSeasons } from './seasons.js';
import { addMonths } from './dates.js';

// The 15 parts of PR, each with a one-line status from what PR Desk holds.
// Parts not built yet say what's coming, so the Overview is honest about gaps.
export const COMPONENTS = [
  { n: 1, key: 'strategy', name: 'Strategic communications', view: 'strategy' },
  { n: 2, key: 'positioning', name: 'Brand positioning', view: 'angles' },
  { n: 3, key: 'media', name: 'Media relations', view: 'board' },
  { n: 4, key: 'publicity', name: 'Publicity', view: 'today' },
  { n: 5, key: 'reputation', name: 'Reputation management', view: 'mentions' },
  { n: 6, key: 'thought', name: 'Thought leadership', view: 'work' },
  { n: 7, key: 'content', name: 'Content and storytelling', view: 'stories' },
  { n: 8, key: 'digital', name: 'Digital and social PR', view: 'work' },
  { n: 9, key: 'creators', name: 'Influencer and creator relations', view: 'work' },
  { n: 10, key: 'community', name: 'Community relations', view: 'work' },
  { n: 11, key: 'crisis', name: 'Crisis communications', view: 'crisis' },
  { n: 12, key: 'public', name: 'Public affairs', view: 'work' },
  { n: 13, key: 'internal', name: 'Internal communications', view: 'work' },
  { n: 14, key: 'events', name: 'Events and experiential PR', view: 'events' },
  { n: 15, key: 'measure', name: 'Research, measurement and evaluation', view: 'insights' },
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
  // Windows starting in the next 12 months for this brand (or with no brand ticked), and how many have a plan.
  const ahead = today ? listSeasons(data, { from: today, to: addMonths(today, 12) }).filter((w) => w.start >= today && (!brandId || !w.brandIds.length || w.brandIds.includes(brandId))) : [];
  const windowsLine = ahead.length ? ` · ${count(ahead.length, 'window')} ahead, ${ahead.filter(isPlanned).length} planned` : '';
  const positioned = brands.filter((b) => strategies[b.id]?.positioning).length;
  const work = mine(data.work);
  const workOf = (part) => {
    const items = work.filter((w) => w.part === part);
    return items.length ? `${count(items.length, 'piece of work', 'pieces of work')}, ${items.filter((w) => w.status === 'in progress').length} in progress` : 'Nothing yet';
  };
  const people = (group, one, many) => count((data.contacts ?? []).filter((c) => contactGroup(c.role) === group).length, one, many);
  const rep = reputationOf(data, { today, brandId });
  const repCount = rep.counts.positive + rep.counts.neutral + rep.counts.negative;
  const reputation = [
    repCount ? count(repCount, 'mention') + ' this quarter' : 'No mentions logged this quarter',
    rep.counts.negative ? `${rep.counts.negative} negative` : null,
    rep.newFromMargot ? `${rep.newFromMargot} new from Margot` : null,
    rep.checkDue ? 'quarterly check due' : 'checked this quarter',
  ].filter(Boolean).join(' · ');
  const stories = mine(data.stories);
  const events = listEvents(data, { today, brandId });
  const upcoming = events.filter((e) => e.state === 'upcoming');
  const eventDue = crisis ? 0 : eventFollowUpsDue(data, { today, brandId }).length;
  const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const eventsLine = events.length
    ? [`${upcoming.length} upcoming`, upcoming[0] ? `next: ${upcoming[0].title}, ${day(upcoming[0].date)}` : null, eventDue ? count(eventDue, 'follow-up due', 'follow-ups due') : null].filter(Boolean).join(' · ')
    : 'No events yet';
  const live = {
    events: eventsLine,
    reputation,
    content: stories.length ? `${count(stories.length, 'story', 'stories')} · ${stories.filter((s) => s.inDeck).length} in the deck` : 'No stories banked yet',
    strategy: strategy + windowsLine,
    digital: `${workOf('digital')} · posts live in Publishing Desk`,
    creators: `${people('creators', 'creator')} · ${workOf('creators')}`,
    community: `${people('community', 'community partner')} · ${workOf('community')}`,
    public: `${people('public', 'policymaker or institution', 'policymakers or institutions')} · ${workOf('public')}`,
    internal: `${people('internal', 'team member')} · ${workOf('internal')}`,
    positioning: `${count(brands.length, 'brand')} · ${count(mine(data.angles).length, 'angle')} · ${brandId ? (positioned ? 'positioning set' : 'positioning not set') : `positioning ${positioned} of ${brands.length}`}`,
    media: `${people('press', 'contact')} · ${count(out.length, 'pitch out', 'pitches out')} · ${count(due.length, 'follow-up due', 'follow-ups due')}`,
    publicity: `${count(finds.length, 'open find from Margot', 'open finds from Margot')} · ${booked.length} booked`,
    thought: `${count(termsCount, 'research term')} · ${workOf('thought')}`,
    crisis: crisis ? `Open now: ${crisis.title}` : `No crisis open · ${count(ready, 'approved statement')} ready`,
    measure: `${count(coverage.length, 'piece of coverage', 'pieces of coverage')} · ${booked.length} of ${count(pitched.length, 'pitch out', 'pitches out')} got a yes`,
  };

  return COMPONENTS.map(({ n, key, name, view, coming }) => (view
    ? { n, key, name, state: 'live', view, summary: live[key], alert: key === 'crisis' && Boolean(crisis) }
    : { n, key, name, state: 'coming', view: null, summary: `Coming next: ${coming}`, alert: false }));
}
