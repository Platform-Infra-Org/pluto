import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import express from 'express';
import request from 'supertest';
import { ExternalVerifier } from './externalAuth';
import { quotaPrincipalOf } from './quotaPrincipal';
import { createQuotaRouter } from './quotaRouter';
import { Limits, QuotaRow } from './quotaStore';
import { createRouter, guardCatalog } from './router';
import { NodeRow } from './store';

const node = (
  id: number,
  parentId: number | null,
  level: NodeRow['level'],
  name: string,
): NodeRow => ({ id, parentId, level, name, config: {} });

// Two islands: s/n/r/a ("r › a") and s/n/r/b ("r › b").
const NODES = [
  node(1, null, 'space', 's'),
  node(2, 1, 'network', 'n'),
  node(3, 2, 'region', 'r'),
  node(4, 3, 'island', 'a'),
  node(5, 3, 'island', 'b'),
];
const PROJECTS = ['checkout', 'payments', 'search'];

const ADMIN = 'user:default/admin';
const MEMBER = 'user:default/alice';
const GROUPS: Record<string, string[]> = {
  [ADMIN]: ['group:default/platform-admins'],
  [MEMBER]: ['group:default/payments', 'group:default/not-a-project'],
};

/** Services go through the real rule; users by the GROUPS fixture. */
const servicePrincipalOf = quotaPrincipalOf({
  auth: mockServices.auth(),
  userInfo: mockServices.userInfo(),
  adminGroups: [],
});
const principalOf = async (c: BackstageCredentials) => {
  const p = c.principal as { type: string; userEntityRef?: string };
  if (p.type === 'service') return servicePrincipalOf(c);
  const groups = GROUPS[p.userEntityRef!] ?? [];
  const isAdmin = groups.includes('group:default/platform-admins');
  return { isAdmin, canWrite: isAdmin, groups, userRef: p.userEntityRef };
};

/** A service token from the requests plugin, the one quota writer. */
const asRequestsPlugin = mockCredentials.service.header({
  onBehalfOf: mockCredentials.service('plugin:platform-requests'),
  targetPluginId: 'test', // mockServices.httpAuth's default plugin id
});

function fakeQuotaStore(rows: QuotaRow[] = []) {
  return {
    rows,
    async list(filter?: { project?: string }) {
      return rows.filter(r => !filter?.project || r.project === filter.project);
    },
    async setLimits(
      project: string,
      location: string,
      limits: Limits,
      updatedBy: string,
    ) {
      let row = rows.find(
        r => r.project === project && r.location === location,
      );
      if (!row) {
        row = {
          project,
          location,
          limits,
          used: {
            cpuCores: null,
            memoryGib: null,
            storageGib: null,
            syncedAt: null,
          },
          updatedBy,
          updatedAt: null,
        };
        rows.push(row);
      }
      Object.assign(row, { limits, updatedBy, updatedAt: 'now' });
      return row;
    },
  };
}

async function app({
  quotas = fakeQuotaStore(),
  verifier,
  anonymous = false,
  listProjects = async () => PROJECTS,
}: {
  quotas?: ReturnType<typeof fakeQuotaStore>;
  verifier?: ExternalVerifier;
  anonymous?: boolean;
  listProjects?: () => Promise<string[]>;
} = {}) {
  const store = { loadNodes: async () => NODES, loadNaming: async () => [] };
  const router = await createRouter({
    httpAuth: mockServices.httpAuth(
      anonymous ? { defaultCredentials: mockCredentials.none() } : undefined,
    ),
    store,
    listProjects,
    verifier,
    logger: mockServices.logger.mock(),
    quotas: createQuotaRouter({
      httpAuth: mockServices.httpAuth(),
      quotaStore: quotas,
      store,
      listProjects,
      principalOf,
    }),
  });
  return express().use(router);
}

const as = (ref: string) => mockCredentials.user.header(ref);
const valid = {
  project: 'payments',
  location: 's/n/r/a',
  cpuCores: 4,
  memoryGib: 16,
  storageGib: 100,
};

describe('GET /quotas?project', () => {
  it('shows a member every location, defaulting to zero', async () => {
    const res = await request(await app())
      .get('/quotas?project=payments')
      .set('Authorization', as(MEMBER));
    expect(res.status).toBe(200);
    expect(res.body.project).toBe('payments');
    expect(res.body.quotas.map((q: any) => q.location)).toEqual([
      's/n/r/a',
      's/n/r/b',
    ]);
    expect(res.body.quotas[0]).toEqual({
      location: 's/n/r/a',
      label: 'r › a',
      limits: { cpuCores: 0, memoryGib: 0, storageGib: 0 },
      used: {
        cpuCores: null,
        memoryGib: null,
        storageGib: null,
        syncedAt: null,
      },
      usageStale: false,
    });
  });

  it("refuses a project the user isn't a member of", async () => {
    const res = await request(await app())
      .get('/quotas?project=checkout')
      .set('Authorization', as(MEMBER));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ detail: 'Not a member of checkout' });
  });

  it('never treats an empty project as "all"', async () => {
    const res = await request(await app())
      .get('/quotas?project=')
      .set('Authorization', as(MEMBER));
    expect(res.status).toBe(422);
  });

  it('404s an unknown project for an admin', async () => {
    const res = await request(await app())
      .get('/quotas?project=nope')
      .set('Authorization', as(ADMIN));
    expect(res.status).toBe(404);
  });

  it('flags usage older than the stale window', async () => {
    const quotas = fakeQuotaStore();
    await quotas.setLimits('payments', 's/n/r/a', valid, ADMIN);
    quotas.rows[0].used = {
      cpuCores: 1,
      memoryGib: 2,
      storageGib: 3,
      syncedAt: new Date(Date.now() - 16 * 60_000).toISOString(),
    };
    const res = await request(await app({ quotas }))
      .get('/quotas?project=payments')
      .set('Authorization', as(MEMBER));
    expect(res.body.quotas[0]).toMatchObject({
      limits: { cpuCores: 4, memoryGib: 16, storageGib: 100 },
      used: { cpuCores: 1 },
      usageStale: true,
    });
  });
});

describe('GET /quotas/projects', () => {
  it("lists a member's own projects that are catalog groups", async () => {
    const res = await request(await app())
      .get('/quotas/projects')
      .set('Authorization', as(MEMBER));
    expect(res.body).toEqual({ payments: 'payments' });
  });

  it('lists every project for an admin', async () => {
    const res = await request(await app())
      .get('/quotas/projects')
      .set('Authorization', as(ADMIN));
    expect(res.body).toEqual({
      checkout: 'checkout',
      payments: 'payments',
      search: 'search',
    });
  });

  it('labels PLATFORM_ groups without the prefix, unless two would share a label', async () => {
    const res = await request(
      await app({
        listProjects: async () => ['PLATFORM_platform', 'PLATFORM_x', 'x'],
      }),
    )
      .get('/quotas/projects')
      .set('Authorization', as(ADMIN));
    expect(res.body).toEqual({
      platform: 'PLATFORM_platform',
      PLATFORM_x: 'PLATFORM_x',
      x: 'x',
    });
  });
});

describe('GET /quotas/locations', () => {
  it('maps label to path', async () => {
    const res = await request(await app())
      .get('/quotas/locations')
      .set('Authorization', as(MEMBER));
    expect(res.body).toEqual({ 'r › a': 's/n/r/a', 'r › b': 's/n/r/b' });
  });
});

describe('GET /quotas', () => {
  it('is admin only', async () => {
    const res = await request(await app())
      .get('/quotas')
      .set('Authorization', as(MEMBER));
    expect(res.status).toBe(403);
  });

  it('marks rows on a removed island stale, and hides them from members', async () => {
    const quotas = fakeQuotaStore();
    await quotas.setLimits('payments', 's/n/r/gone', valid, ADMIN);
    const a = await app({ quotas });

    const all = await request(a).get('/quotas').set('Authorization', as(ADMIN));
    expect(all.status).toBe(200);
    expect(all.body.quotas).toEqual([
      expect.objectContaining({
        project: 'payments',
        location: 's/n/r/gone',
        label: null,
        stale: true,
      }),
    ]);

    const mine = await request(a)
      .get('/quotas?project=payments')
      .set('Authorization', as(MEMBER));
    expect(mine.body.quotas.map((q: any) => q.location)).toEqual([
      's/n/r/a',
      's/n/r/b',
    ]);
    expect(mine.body.quotas[0].limits.cpuCores).toBe(0);
  });
});

describe('PUT /quotas', () => {
  it('is refused for a non-admin', async () => {
    const res = await request(await app())
      .put('/quotas')
      .set('Authorization', as(MEMBER))
      .send(valid);
    expect(res.status).toBe(403);
  });

  it.each([
    ['negative', { cpuCores: -1 }],
    ['fractional', { cpuCores: 1.5 }],
    ['over the int4 maximum', { cpuCores: 1e12 }],
    ['a string', { cpuCores: '4' }],
    ['missing', { cpuCores: undefined }],
    ['an unknown location', { location: 's/n/r/gone' }],
    ['an unknown project', { project: 'nope' }],
    ['a missing project', { project: undefined }],
  ])('422s %s', async (_name, patch) => {
    const quotas = fakeQuotaStore();
    const res = await request(await app({ quotas }))
      .put('/quotas')
      .set('Authorization', as(ADMIN))
      .send({ ...valid, ...patch });
    expect(res.status).toBe(422);
    expect(typeof res.body.detail).toBe('string');
    expect(quotas.rows).toEqual([]);
  });

  it('refuses a limit below what is in use, naming each resource', async () => {
    const quotas = fakeQuotaStore([
      {
        project: 'payments',
        location: 's/n/r/a',
        limits: { cpuCores: 20, memoryGib: 64, storageGib: 500 },
        used: {
          cpuCores: 13.2,
          memoryGib: 40,
          storageGib: 300,
          syncedAt: 'then',
        },
        updatedBy: 'x',
        updatedAt: null,
      },
    ]);
    const res = await request(await app({ quotas }))
      .put('/quotas')
      .set('Authorization', as(ADMIN))
      .send({ ...valid, cpuCores: 13, memoryGib: 40, storageGib: 299 });
    expect(res.status).toBe(422);
    expect(res.body.detail).toBe(
      "CPU can't go below the 14 cores in use; Storage can't go below the 300 GiB in use",
    );
    expect(quotas.rows[0].limits.cpuCores).toBe(20);
  });

  it('lowers a limit down to exactly what is in use', async () => {
    const quotas = fakeQuotaStore([
      {
        project: 'payments',
        location: 's/n/r/a',
        limits: { cpuCores: 20, memoryGib: 64, storageGib: 500 },
        used: {
          cpuCores: 14,
          memoryGib: 40,
          storageGib: 300,
          syncedAt: 'then',
        },
        updatedBy: 'x',
        updatedAt: null,
      },
    ]);
    const res = await request(await app({ quotas }))
      .put('/quotas')
      .set('Authorization', as(ADMIN))
      .send({ ...valid, cpuCores: 14, memoryGib: 40, storageGib: 300 });
    expect(res.status).toBe(200);
  });

  it('stores the admin as updatedBy', async () => {
    const res = await request(await app())
      .put('/quotas')
      .set('Authorization', as(ADMIN))
      .send(valid);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      project: 'payments',
      location: 's/n/r/a',
      limits: { cpuCores: 4, memoryGib: 16, storageGib: 100 },
      updatedBy: ADMIN,
    });
  });

  it("ignores a user's own updatedBy", async () => {
    const res = await request(await app())
      .put('/quotas')
      .set('Authorization', as(ADMIN))
      .send({ ...valid, updatedBy: 'request:7' });
    expect(res.body.updatedBy).toBe(ADMIN);
  });

  it("stores the requests plugin's updatedBy as given", async () => {
    const res = await request(await app())
      .put('/quotas')
      .set('Authorization', asRequestsPlugin)
      .send({ ...valid, updatedBy: 'request:7' });
    expect(res.status).toBe(200);
    expect(res.body.updatedBy).toBe('request:7');
  });

  it('lets any other service read every quota but not write (403)', async () => {
    // Default subject `external:test-service`: a static externalAccess token.
    const external = mockCredentials.service.header();
    const read = await request(await app())
      .get('/quotas')
      .set('Authorization', external);
    expect(read.status).toBe(200);
    const write = await request(await app())
      .put('/quotas')
      .set('Authorization', external)
      .send(valid);
    expect(write.status).toBe(403);
  });
});

it('answers a catalog outage with 503 {detail}, as plugin.ts wires it', async () => {
  const res = await request(
    await app({
      listProjects: guardCatalog(async () => {
        throw new Error('catalog down');
      }, mockServices.logger.mock()),
    }),
  )
    .get('/quotas/projects')
    .set('Authorization', as(MEMBER));
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ detail: 'Catalog unavailable' });
});

describe('external tokens', () => {
  const stub: ExternalVerifier = {
    headerName: 'Authorization',
    verify: async () => ({ ok: true, subject: 'argo' }),
  };

  it.each([
    ['get', '/quotas'],
    ['get', '/quotas?project=payments'],
    ['get', '/quotas/projects'],
    ['get', '/QUOTAS/locations/'],
    ['put', '/quotas'],
  ] as const)('refuses %s %s with 401', async (method, path) => {
    const res = await request(await app({ anonymous: true, verifier: stub }))
      [method](path)
      .set('Authorization', 'Bearer good');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ detail: 'Not authenticated' });
  });

  it('still lets them reach the rest of the API', async () => {
    const res = await request(await app({ anonymous: true, verifier: stub }))
      .get('/projects')
      .set('Authorization', 'Bearer good');
    expect(res.status).toBe(200);
  });
});
