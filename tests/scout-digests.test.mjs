import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitDigest, fromMessages } from '../scout/digests.mjs';

const DIGEST = `Good morning! Here are today's queries.

-----------------------------------
1) Summary: Adults who learned a new craft after 40
Name: Sam Rivera
Media Outlet: The Daily Edit
Category: Lifestyle
Email: query-abc123@example-haro.com
Deadline: 6:00 PM EST - 30 December
Query:
I'm writing about adults picking up crafts later in life. Tell me what you learned
and how you share it.
Requirements:
Must be 40+.
-----------------------------------
2) Summary: Best winter hobby apps
Name: Ana Ortiz
Media Outlet: Tech Weekly
Email: ana@example.com
Deadline: 12/23/2026
Query:
Which hobby apps do you use? Sponsored placements available for $99.
-----------------------------------
Unsubscribe: https://example-haro.com/unsub
`;

test('a digest splits into one request per query with its fields', () => {
  const out = splitDigest(DIGEST, { year: 2026 });
  assert.equal(out.length, 2);
  assert.deepEqual(
    [out[0].title, out[0].requester, out[0].outlet, out[0].deadline, out[0].routes[0]],
    ['Adults who learned a new craft after 40', 'Sam Rivera', 'The Daily Edit', '2026-12-30', { kind: 'email', value: 'query-abc123@example-haro.com' }],
  );
  assert.match(out[0].text, /picking up crafts later in life[\s\S]*Must be 40\+/);
  assert.equal(out[1].deadline, '2026-12-23');
});

test('the intro and unsubscribe footer are not requests', () => {
  const out = splitDigest(DIGEST, { year: 2026 });
  assert.ok(out.every((r) => !/Good morning|Unsubscribe/.test(r.text)));
});

test('a deadline it cannot read is kept as words for Margot', () => {
  const [r] = splitDigest('Summary: Podcast guests\nEmail: a@example.com\nDeadline: ASAP, end of week\nQuery: Looking for founders.', { year: 2026 });
  assert.equal(r.deadline, null);
  assert.equal(r.deadlineText, 'ASAP, end of week');
});

test('anything mentioning payment to be featured is flagged', () => {
  const out = splitDigest(DIGEST, { year: 2026 });
  assert.equal(out[0].looksPaid, false);
  assert.equal(out[1].looksPaid, true);
});

test('messages become requests with a stable reference to the email they came in', () => {
  const out = fromMessages([
    { messageId: '<m1@example.com>', subject: 'HARO: Lifestyle', sender: 'HARO <haro@featured.example>', received: '2026-12-21T11:00:00Z', content: DIGEST },
  ], { year: 2026 });
  assert.equal(out.length, 2);
  assert.equal(out[0].source, 'email');
  assert.equal(out[0].sourceRef, 'email:<m1@example.com>#1');
  assert.equal(out[1].sourceRef, 'email:<m1@example.com>#2');
  assert.equal(out[0].digest, 'HARO: Lifestyle');
});
