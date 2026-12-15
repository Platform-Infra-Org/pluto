import { projectLabel } from '@internal/plugin-platform-common';
import {
  BackstageCredentials,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import express from 'express';
import Router from 'express-promise-router';
import { islandLocations } from './locations';
import { Limits, QuotaStore } from './quotaStore';
import { HttpError } from './router';
import { ConfigStore } from './store';

export type Principal = {
  /** Reads every project's quotas. */
  isAdmin: boolean;
  /** May `PUT /quotas`: admin users and the requests plugin only. */
  canWrite: boolean;
  /** The caller's ownershipEntityRefs; empty for service callers. */
  groups: string[];
  /** Absent for service callers. */
  userRef?: string;
};

const LIMITS = ['cpuCores', 'memoryGib', 'storageGib'] as const;
/** The columns are int4 on Postgres; anything larger would 500 there. */
const MAX_LIMIT = 2147483647;
const NAMES: Record<(typeof LIMITS)[number], [string, string]> = {
  cpuCores: ['CPU', 'cores'],
  memoryGib: ['Memory', 'GiB'],
  storageGib: ['Storage', 'GiB'],
};

/**
 * Per-project quotas. Members see their own projects' quotas; admins and
 * service callers see all; only admins and the requests plugin edit. External SSO tokens are refused outright.
 * Mounted by `createRouter` after its auth middleware.
 */
export function createQuotaRouter(opts: {
  httpAuth: HttpAuthService;
  quotaStore: Pick<QuotaStore, 'list' | 'setLimits'>;
  store: Pick<ConfigStore, 'loadNodes'>;
  listProjects: () => Promise<string[]>;
  principalOf: (credentials: BackstageCredentials) => Promise<Principal>;
  /** Usage synced longer ago than this is flagged `usageStale`. */
  usageStaleAfterMs?: number;
}): express.Router {
  const { httpAuth, quotaStore, store, listProjects, principalOf } = opts;
  const staleAfter = opts.usageStaleAfterMs ?? 15 * 60_000;
  const router = Router();

  // A prefix match, so it also covers `/QUOTAS/x/` — Express routes are
  // case-insensitive and allow a trailing slash.
  router.use(
    '/quotas',
    (_req, res, next) => {
      if (res.locals.external) throw new HttpError(401, 'Not authenticated');
      next();
    },
    express.json(),
  );

  const principal = async (req: express.Request) =>
    principalOf(
      await httpAuth.credentials(req, { allow: ['user', 'service'] }),
    );

  const isMember = (p: Principal, project: string) =>
    p.isAdmin || p.groups.includes(`group:default/${project}`);

  const locations = async () => islandLocations(await store.loadNodes());

  router.get('/quotas/projects', async (req, res) => {
    const p = await principal(req);
    const mine = (await listProjects()).filter(x => isMember(p, x));
    // Label → group. Two groups that would share a label keep their names.
    const labels = mine.map(projectLabel);
    res.json(
      Object.fromEntries(
        mine.map((x, i) => [
          labels.indexOf(labels[i]) === labels.lastIndexOf(labels[i])
            ? labels[i]
            : x,
          x,
        ]),
      ),
    );
  });

  router.get('/quotas/locations', async (_req, res) => {
    res.json(
      Object.fromEntries((await locations()).map(l => [l.label, l.path])),
    );
  });

  router.get('/quotas', async (req, res) => {
    const p = await principal(req);

    if (!('project' in req.query)) {
      if (!p.isAdmin) throw new HttpError(403, 'Admins only');
      const labels = new Map((await locations()).map(l => [l.path, l.label]));
      const rows = await quotaStore.list();
      res.json({
        quotas: rows.map(r => ({
          ...r,
          label: labels.get(r.location) ?? null,
          stale: !labels.has(r.location),
        })),
      });
      return;
    }

    // Never let an empty project through: `list` reads it as "all rows".
    const project = req.query.project;
    if (typeof project !== 'string' || !project) {
      throw new HttpError(422, 'project must be a non-empty string');
    }
    if (!isMember(p, project)) {
      throw new HttpError(403, `Not a member of ${project}`);
    }
    if (!(await listProjects()).includes(project)) {
      throw new HttpError(404, `Unknown project ${project}`);
    }
    const rows = new Map(
      (await quotaStore.list({ project })).map(r => [r.location, r]),
    );
    const now = Date.now();
    res.json({
      project,
      quotas: (await locations()).map(l => {
        const row = rows.get(l.path);
        const syncedAt = row?.used.syncedAt ?? null;
        return {
          location: l.path,
          label: l.label,
          limits: row?.limits ?? { cpuCores: 0, memoryGib: 0, storageGib: 0 },
          used: row?.used ?? {
            cpuCores: null,
            memoryGib: null,
            storageGib: null,
            syncedAt: null,
          },
          usageStale:
            syncedAt !== null && now - Date.parse(syncedAt) > staleAfter,
        };
      }),
    });
  });

  router.put('/quotas', async (req, res) => {
    const p = await principal(req);
    if (!p.canWrite) throw new HttpError(403, 'Admins only');

    const body = req.body ?? {};
    for (const k of LIMITS) {
      if (!Number.isInteger(body[k]) || body[k] < 0 || body[k] > MAX_LIMIT) {
        throw new HttpError(
          422,
          `${k} must be an integer from 0 to ${MAX_LIMIT}`,
        );
      }
    }
    const { project, location } = body;
    if (
      typeof project !== 'string' ||
      !(await listProjects()).includes(project)
    ) {
      throw new HttpError(422, `Unknown project ${project}`);
    }
    if (
      typeof location !== 'string' ||
      !(await locations()).some(l => l.path === location)
    ) {
      throw new HttpError(422, `Unknown location ${location}`);
    }
    // A limit never drops below what the cloud reports in use (rounded up:
    // usage can be fractional, limits are whole). Unsynced usage is no floor.
    const used = (await quotaStore.list({ project })).find(
      r => r.location === location,
    )?.used;
    const below = LIMITS.flatMap(k => {
      const u = used?.[k];
      if (u === null || u === undefined || body[k] >= Math.ceil(u)) return [];
      const [name, unit] = NAMES[k];
      return [`${name} can't go below the ${Math.ceil(u)} ${unit} in use`];
    });
    if (below.length) throw new HttpError(422, below.join('; '));
    // A user is recorded as themselves; a service (a workflow) names the
    // request it acts for.
    const updatedBy =
      p.userRef ??
      (typeof body.updatedBy === 'string' && body.updatedBy
        ? body.updatedBy
        : 'service');
    const limits = Object.fromEntries(LIMITS.map(k => [k, body[k]])) as Limits;
    res.json(await quotaStore.setLimits(project, location, limits, updatedBy));
  });

  return router;
}
