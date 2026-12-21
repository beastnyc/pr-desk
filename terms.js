import * as realFs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Bianca's research terms, read straight from Terms Studio's own save file.
// Read only: nothing here writes to Terms Studio. Only her adopted terms (tier "mine")
// come through, and only their short public-safe fields: working notes, practice,
// lineage and reflections stay in Terms Studio. Her verbatim voice captures come
// through only when includeVoice is on.
export const DEFAULT_TERMS_FILE = path.join(os.homedir(), 'Projects', 'terms-studio', 'data', 'studio-workspace.json');
const LIMIT = { about: 600, bestDescribes: 400, differs: 400, ownWords: 400 };
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function createTerms({ file = DEFAULT_TERMS_FILE, includeVoice = false, fs = {} } = {}) {
  const io = { ...realFs, ...fs };
  let cache = { mtime: 0, value: null };

  async function list() {
    let stat;
    try { stat = await io.stat(file); } catch (err) {
      if (err.code === 'ENOENT') return { available: false, terms: [] };
      throw err;
    }
    if (cache.value && cache.mtime === stat.mtimeMs) return cache.value;
    const workspace = JSON.parse(await io.readFile(file, 'utf8'));
    const terms = Object.entries(workspace.terms ?? {})
      .filter(([, t]) => t?.tier === 'mine')
      .map(([id, t]) => {
        const f = t.fields ?? {};
        const term = {
          id,
          name: text(t.meta?.label, 120) || id.replace(/^term:/, ''),
          kind: text(t.kind, 40) || null,
          about: text(f.about, LIMIT.about),
          bestDescribes: text(f.bestDescribes, LIMIT.bestDescribes),
          differs: text(f.differs, LIMIT.differs),
          drafted: Object.keys(t.aiDrafted ?? {}).filter((k) => ['about', 'bestDescribes', 'differs'].includes(k)),
        };
        if (includeVoice) {
          term.ownWords = (Array.isArray(t.voiceCaptures) ? t.voiceCaptures : []).map((c) => text(c?.text, LIMIT.ownWords)).filter(Boolean);
        }
        return term;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    cache = { mtime: stat.mtimeMs, value: { available: true, terms } };
    return cache.value;
  }

  return { list, file };
}
