import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTerms } from '../terms.js';

const workspace = {
  version: 2,
  terms: {
    'term:Cascade Synthesis': {
      tier: 'mine', kind: 'concept', status: 'developing', meta: { label: 'Cascade Synthesis' },
      fields: { about: 'Insights across domains chain. Each connection unlocks another.', bestDescribes: 'The multi-interest person.', differs: 'Not mere breadth.', lineage: 'long history', shape: 'x' },
      aiDrafted: { about: '2026-09-29', differs: '2026-09-29' },
      notes: 'PRIVATE working note', voiceCaptures: [{ text: 'my own words here', at: '2026-07-28' }], practice: { notes: 'PRIVATE practice' },
    },
    'term:Infinite-tabs paralysis': { tier: 'mine', kind: 'concept', fields: { about: 'The freeze from too many open projects.' }, aiDrafted: {} },
    'term:Flow State': { tier: 'library', kind: 'concept', fields: { about: 'Borrowed.' } },
    'term:No fields': { tier: 'mine' },
  },
};

async function withFile(data) {
  const dir = await mkdtemp(path.join(tmpdir(), 'prd-terms-'));
  const file = path.join(dir, 'studio-workspace.json');
  if (data) await writeFile(file, JSON.stringify(data));
  return file;
}

test('only your adopted terms come through, sorted by name, with their short fields', async () => {
  const t = createTerms({ file: await withFile(workspace) });
  const { available, terms } = await t.list();
  assert.equal(available, true);
  assert.deepEqual(terms.map((x) => x.name), ['Cascade Synthesis', 'Infinite-tabs paralysis', 'No fields']);
  const cs = terms[0];
  assert.equal(cs.id, 'term:Cascade Synthesis');
  assert.equal(cs.kind, 'concept');
  assert.equal(cs.about, 'Insights across domains chain. Each connection unlocks another.');
  assert.equal(cs.bestDescribes, 'The multi-interest person.');
  assert.deepEqual(cs.drafted, ['about', 'differs'], 'AI-drafted fields are marked');
});

test('private parts never leave Terms Studio: notes, practice, lineage, and voice captures by default', async () => {
  const file = await withFile(workspace);
  const plain = JSON.stringify(await createTerms({ file }).list());
  for (const secret of ['PRIVATE working note', 'PRIVATE practice', 'long history', 'my own words here']) assert.ok(!plain.includes(secret), secret);
  const withVoice = await createTerms({ file, includeVoice: true }).list();
  assert.deepEqual(withVoice.terms[0].ownWords, ['my own words here']);
  assert.ok(!JSON.stringify(withVoice).includes('PRIVATE'));
});

test('a missing file means Terms Studio is not connected, not an error', async () => {
  const t = createTerms({ file: await withFile(null) });
  assert.deepEqual(await t.list(), { available: false, terms: [] });
});

test('long text is trimmed so a term stays a short note', async () => {
  const big = { terms: { 'term:Big': { tier: 'mine', fields: { about: 'a'.repeat(5000) } } } };
  const { terms } = await createTerms({ file: await withFile(big) }).list();
  assert.ok(terms[0].about.length <= 700);
});

test('the file is never written', async () => {
  const file = await withFile(workspace);
  const calls = [];
  const fs = { readFile: (await import('node:fs/promises')).readFile, stat: (await import('node:fs/promises')).stat, writeFile: () => calls.push('write'), rename: () => calls.push('rename') };
  await createTerms({ file, fs }).list();
  assert.deepEqual(calls, []);
});
