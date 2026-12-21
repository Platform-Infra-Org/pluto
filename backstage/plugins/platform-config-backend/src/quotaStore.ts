import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { Knex } from 'knex';

const migrationsDir = resolvePackagePath(
  '@internal/backstage-plugin-platform-config-backend',
  'migrations',
);

export type Limits = {
  cpuCores: number;
  memoryGib: number;
  storageGib: number;
};

export type Usage = {
  cpuCores: number | null;
  memoryGib: number | null;
  storageGib: number | null;
  syncedAt: string | null;
};

export type QuotaRow = {
  project: string;
  location: string;
  limits: Limits;
  used: Usage;
  updatedBy: string | null;
  updatedAt: string | null;
};

// SQLite hands timestamps back as numbers or strings, Postgres as Date.
const iso = (v: unknown): string | null =>
  v === null || v === undefined ? null : new Date(v as string).toISOString();
const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

/** Per-project quota limits and last-synced usage, in the plugin database. */
export class QuotaStore {
  private constructor(private readonly db: Knex) {}

  static async create(database: DatabaseService): Promise<QuotaStore> {
    const db = await database.getClient();
    await db.migrate.latest({ directory: migrationsDir });
    return new QuotaStore(db);
  }

  async list(filter?: { project?: string }): Promise<QuotaRow[]> {
    const q = this.db('config_quotas')
      .select()
      .orderBy(['project', 'location']);
    if (filter?.project) q.where('project', filter.project);
    return (await q).map(r => ({
      project: r.project,
      location: r.location,
      limits: {
        cpuCores: Number(r.cpu_cores),
        memoryGib: Number(r.memory_gib),
        storageGib: Number(r.storage_gib),
      },
      used: {
        cpuCores: num(r.used_cpu_cores),
        memoryGib: num(r.used_memory_gib),
        storageGib: num(r.used_storage_gib),
        syncedAt: iso(r.used_synced_at),
      },
      updatedBy: r.updated_by ?? null,
      updatedAt: iso(r.updated_at),
    }));
  }

  async setLimits(
    project: string,
    location: string,
    limits: Limits,
    updatedBy: string,
  ): Promise<QuotaRow> {
    await this.db('config_quotas')
      .insert({
        project,
        location,
        cpu_cores: limits.cpuCores,
        memory_gib: limits.memoryGib,
        storage_gib: limits.storageGib,
        updated_by: updatedBy,
        updated_at: new Date(),
      })
      .onConflict(['project', 'location'])
      .merge([
        'cpu_cores',
        'memory_gib',
        'storage_gib',
        'updated_by',
        'updated_at',
      ]);
    return (await this.list({ project })).find(r => r.location === location)!;
  }

  async setUsage(
    project: string,
    location: string,
    used: Omit<Usage, 'syncedAt'>,
    syncedAt: Date,
  ): Promise<void> {
    await this.db('config_quotas')
      .insert({
        project,
        location,
        used_cpu_cores: used.cpuCores,
        used_memory_gib: used.memoryGib,
        used_storage_gib: used.storageGib,
        used_synced_at: syncedAt,
      })
      .onConflict(['project', 'location'])
      .merge([
        'used_cpu_cores',
        'used_memory_gib',
        'used_storage_gib',
        'used_synced_at',
      ]);
  }
}
