// Searches Margot runs with her own web search tool to find openings nobody posted to a request feed.
// Only live brands are searched for, so nothing unlaunched gets announced.

export const KINDS = ['podcast guest', 'contributor call', 'feature or roundup', 'speaking', 'awards'];

const TEMPLATES = {
  'podcast guest': (topic) => `podcast "be a guest" OR "guest application" ${topic}`,
  'contributor call': (topic) => `"write for us" OR "call for contributors" ${topic}`,
  'feature or roundup': (topic) => `"looking for" OR "call for" stories ${topic} newsletter feature`,
  speaking: (topic, year) => `"call for speakers" OR "call for proposals" ${year} ${topic}`,
  awards: (topic, year) => `${year} awards "now open" OR "nominations open" ${topic}`,
};

const MAX = 12;

export function webQueries(context, { year = new Date().getFullYear() } = {}) {
  const out = [];
  for (const brand of context.brands.filter((b) => b.live)) {
    const topics = brand.angles.length
      // Short words, not an exact phrase: a whole pitch hook in quotes matches nothing.
      ? brand.angles.map((a) => ({ angleId: a.id, topic: a.title }))
      : [{ angleId: null, topic: brand.name }];
    for (const kind of KINDS) {
      for (const { angleId, topic } of topics) out.push({ brandId: brand.id, angleId, kind, query: TEMPLATES[kind](topic, year) });
    }
  }
  // Spread across kinds first, so a brand with many angles doesn't crowd out speaking and awards.
  const byKind = KINDS.map((k) => out.filter((q) => q.kind === k));
  const picked = [];
  for (let i = 0; picked.length < MAX && byKind.some((l) => l[i]); i += 1) {
    for (const list of byKind) if (list[i] && picked.length < MAX) picked.push(list[i]);
  }
  return picked;
}
