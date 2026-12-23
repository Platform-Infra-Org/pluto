import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { Knex } from 'knex';

const migrationsDir = resolvePackagePath(
  '@internal/backstage-plugin-platform-config-backend',
  'migrations',
);

/** The coordinate levels below the root, outermost first. */
export const LEVELS = [
  'space',
  'network',
  'region',
  'island',
  'environment',
] as const;

export type CoordinateLevel = (typeof LEVELS)[number];
export type Level = 'root' | CoordinateLevel;

export type NodeRow = {
  id: number;
  parentId: number | null;
  level: Level;
  name: string;
  config: Record<string, unknown>;
};

/**
 * A node before it has an id: `key` is its path through the tree
 * (`space/a/network/b`), unique within one import, and `parentKey` its
 * parent's — resolved to ids inside {@link ConfigStore.replaceAll}.
 */
export type NewNode = Omit<NodeRow, 'id' | 'parentId'> & {
  key: string;
  parentKey: string | null;
};

export type NamingRow = {
  level: CoordinateLevel;
  name: string;
  tokens: unknown;
};

export type Coordinates = Partial<Record<CoordinateLevel | 'project', string>>;

/** The coordinate tree and naming tokens, in the plugin database. */
export class ConfigStore {
  private constructor(private readonly db: Knex) {}

  static async create(database: DatabaseService): Promise<ConfigStore> {
    const db = await database.getClient();
    await db.migrate.latest({ directory: migrationsDir });
    return new ConfigStore(db);
  }

  async loadNodes(): Promise<NodeRow[]> {
    const rows = await this.db('config_nodes').select().orderBy('id');
    return rows.map(r => ({
      id: Number(r.id),
      parentId: r.parent_id === null ? null : Number(r.parent_id),
      level: r.level,
      name: r.name,
      config: JSON.parse(r.config),
    }));
  }

  async loadNaming(): Promise<NamingRow[]> {
    const rows = await this.db('config_naming')
      .select()
      .orderBy(['level', 'name']);
    return rows.map(r => ({
      level: r.level,
      name: r.name,
      tokens: JSON.parse(r.tokens),
    }));
  }

  async isEmpty(): Promise<boolean> {
    const node = await this.db('config_nodes').first('id');
    const naming = await this.db('config_naming').first('name');
    return !node && !naming;
  }

  /**
   * Replace both tables in one transaction: all of the import, or none.
   * With `onlyIfEmpty`, the tables are locked first and the import is skipped
   * (false) if they already hold data: two replicas starting on an empty
   * database both try the first import, and the second must see the first's.
   */
  async replaceAll(
    nodes: NewNode[],
    naming: NamingRow[],
    opts: { onlyIfEmpty?: boolean } = {},
  ): Promise<boolean> {
    return this.db.transaction(async tx => {
      if (opts.onlyIfEmpty) {
        // SQLite has no LOCK TABLE, and its writers are serialised anyway.
        if (tx.client.dialect === 'postgresql')
          await tx.raw(
            'LOCK TABLE config_nodes, config_naming IN EXCLUSIVE MODE',
          );
        const node = await tx('config_nodes').first('id');
        const name = await tx('config_naming').first('name');
        if (node || name) return false;
      }
      await tx('config_naming').delete();
      await tx('config_nodes').delete();
      const ids = new Map<string, number>();
      for (const n of nodes) {
        const parentId = n.parentKey === null ? null : ids.get(n.parentKey);
        if (parentId === undefined) {
          throw new Error(`node '${n.key}' comes before its parent`);
        }
        const [row] = await tx('config_nodes')
          .insert({
            parent_id: parentId,
            level: n.level,
            name: n.name,
            config: JSON.stringify(n.config),
          })
          .returning('id');
        ids.set(n.key, Number(typeof row === 'object' ? row.id : row));
      }
      if (naming.length) {
        await tx('config_naming').insert(
          naming.map(r => ({
            level: r.level,
            name: r.name,
            tokens: JSON.stringify(r.tokens),
          })),
        );
      }
      return true;
    });
  }
}
