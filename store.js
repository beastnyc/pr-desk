import * as realFs from 'node:fs/promises';
import path from 'node:path';
import { migrateBrands } from './brands.js';

export const EMPTY = Object.freeze({ brands: [], contacts: [], angles: [], pitches: [], coverage: [], opportunities: [] });
const KEEP_BACKUPS = 10;

// All record types live in one file, so a pitch and the contact it points at
// are always saved together.
export function createStore({ dir, now = () => new Date(), fs = {} } = {}) {
  const io = { ...realFs, ...fs };
  const file = path.join(dir, 'pr.json');
  const backups = path.join(dir, 'backups');

  async function load() {
    try {
      const data = { ...structuredClone(EMPTY), ...JSON.parse(await io.readFile(file, 'utf8')) };
      // Older files: free-text project names become brands. Save straight away so the
      // new brand ids are fixed, not minted again on every load.
      if (migrateBrands(data, { now })) await save(data);
      return data;
    } catch (err) {
      if (err.code === 'ENOENT') return structuredClone({ ...EMPTY });
      throw err;
    }
  }

  async function save(data) {
    await io.mkdir(dir, { recursive: true });
    const json = JSON.stringify(data, null, 2) + '\n';
    const temp = `${file}.${process.pid}.tmp`;
    await io.writeFile(temp, json);
    await io.rename(temp, file); // atomic swap: the old file stays whole until this succeeds
    await backup(json);
  }

  async function backup(json) {
    await io.mkdir(backups, { recursive: true });
    const stamp = now().toISOString().replace(/[:.]/g, '-');
    await io.writeFile(path.join(backups, `pr-${stamp}.json`), json);
    const names = (await io.readdir(backups)).filter((n) => /^pr-.*\.json$/.test(n)).sort();
    for (const name of names.slice(0, -KEEP_BACKUPS)) await io.rm(path.join(backups, name));
  }

  return { load, save, file };
}
