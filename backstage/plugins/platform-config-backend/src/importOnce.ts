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
  const [enterprise, naming] = await Promise.all(
    FILES.map(async file => {
      const p = path.join(dir, file);
      try {
        return JSON.parse(await fs.readFile(p, 'utf8'));
      } catch (e) {
        throw new Error(`config import: cannot read ${p}: ${e}`);
      }
    }),
  );
  const rows = mongoToRows(enterprise, naming);
  await store.replaceAll(rows.nodes, rows.naming);
  return { nodes: rows.nodes.length, naming: rows.naming.length };
}
