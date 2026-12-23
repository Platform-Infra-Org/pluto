import fs from 'fs/promises';
import path from 'path';
import { mongoToRows } from './mongoImport';
import { ConfigStore } from './store';

const FILES = ['enterprise_configuration.json', 'naming_conventions.json'];

/**
 * The one-time migration from config-api: load the two `mongoexport
 * --jsonArray` files from `dir` — but only into empty tables. Once pluto holds
 * the data it is the source of truth, and a forgotten `importDir` must never
 * overwrite it. Returns what was imported, or undefined when it skipped.
 */
export async function importOnce(
  store: ConfigStore,
  dir: string,
): Promise<{ nodes: number; naming: number } | undefined> {
  if (!(await store.isEmpty())) return undefined;
  // In order, not Promise.all: with both missing, the error must name the
  // first file every time, not whichever read happened to fail first.
  const read = async (file: string) => {
    const p = path.join(dir, file);
    try {
      return JSON.parse(await fs.readFile(p, 'utf8'));
    } catch (e) {
      throw new Error(`config import: cannot read ${p}: ${e}`);
    }
  };
  const enterprise = await read(FILES[0]);
  const naming = await read(FILES[1]);
  const rows = mongoToRows(enterprise, naming);
  // Checked again under a lock: another replica may have imported meanwhile.
  if (!(await store.replaceAll(rows.nodes, rows.naming, { onlyIfEmpty: true })))
    return undefined;
  return { nodes: rows.nodes.length, naming: rows.naming.length };
}
