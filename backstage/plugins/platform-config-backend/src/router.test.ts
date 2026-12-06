import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import express from 'express';
import request from 'supertest';
import { mongoToRows } from './mongoImport';
import { createRouter } from './router';
import { ExternalVerifier } from './externalAuth';
import { NamingRow, NewNode, NodeRow } from './store';
import { seedEnterprise, seedNaming } from './testSeed';

function withIds(nodes: NewNode[]): NodeRow[] {
  const ids = new Map<string, number>();
  return nodes.map((n, i) => {
    ids.set(n.key, i + 1);
    return {
      id: i + 1,
      parentId: n.parentKey === null ? null : ids.get(n.parentKey)!,
      level: n.level,
      name: n.name,
      config: n.config,
    };
  });
}

const seed = mongoToRows(seedEnterprise, seedNaming);
const PROJECTS = [
  'authentication-service',
  'data-warehouse-pipeline',
  'notification-engine',
  'payment-gateway',
];
const full = {
  space: 'core-infrastructure',
  network: 'backbone-net',
  region: 'us-east',
  island: 'compute-island-a',
  environment: 'production',
  project: 'payment-gateway',
};

/** A verifier that accepts exactly the token `good`. */
const stubVerifier = (headerName = 'Authorization'): ExternalVerifier => ({
  headerName,
  verify: async t =>
    t === 'good'
      ? { ok: true, subject: 'argo' }
      : { ok: false, detail: 'Invalid token' },
});

async function app({
  nodes = withIds(seed.nodes),
  naming = seed.naming as NamingRow[],
  projects = async () => PROJECTS,
  verifier,
  anonymous = false,
}: {
  nodes?: NodeRow[];
  naming?: NamingRow[];
  projects?: () => Promise<string[]>;
  verifier?: ExternalVerifier;
  anonymous?: boolean;
} = {}) {
  const router = await createRouter({
    httpAuth: mockServices.httpAuth(
      anonymous ? { defaultCredentials: mockCredentials.none() } : undefined,
    ),
    store: { loadNodes: async () => nodes, loadNaming: async () => naming },
    listProjects: projects,
    verifier,
    logger: mockServices.logger.mock(),
  });
  return express().use(router);
}

describe('GET /projects', () => {
  it('lists the catalog groups', async () => {
    const res = await request(await app()).get('/projects');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ projects: PROJECTS });
  });

  it('404s when there are none', async () => {
    const res = await request(await app({ projects: async () => [] })).get(
      '/projects',
    );
    expect(res.status).toBe(404);
    expect(res.body.detail.toLowerCase()).toContain('empty');
  });

  it('503s when the catalog is unreachable', async () => {
    const down = async () => {
      throw new Error('ECONNREFUSED');
    };
    const res = await request(await app({ projects: down })).get('/projects');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ detail: 'Catalog unavailable' });
    const cfg = await request(await app({ projects: down }))
      .get('/config')
      .query(full);
    expect(cfg.status).toBe(503);
  });
});

describe('GET /coordinates', () => {
  it('lists every level plus projects', async () => {
    const res = await request(await app()).get('/coordinates');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      space: ['core-infrastructure'],
      network: ['backbone-net'],
      region: ['us-east'],
      island: ['compute-island-a'],
      environment: ['production', 'staging'],
      projects: PROJECTS,
    });
  });

  it('is 200 with empty arrays when nothing is loaded', async () => {
    const res = await request(
      await app({ nodes: [], projects: async () => [] }),
    ).get('/coordinates');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      space: [],
      network: [],
      region: [],
      island: [],
      environment: [],
      projects: [],
    });
  });

  it('serves the tree', async () => {
    const res = await request(await app()).get('/coordinates/tree');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      coordinates: {
        'core-infrastructure': {
          'backbone-net': {
            'us-east': { 'compute-island-a': ['production', 'staging'] },
          },
        },
      },
      projects: PROJECTS,
    });
    const empty = await request(
      await app({ nodes: [], projects: async () => [] }),
    ).get('/coordinates/tree');
    expect(empty.body).toEqual({ coordinates: {}, projects: [] });
  });
});

describe('GET /config', () => {
  it('resolves the cascade', async () => {
    const res = await request(await app())
      .get('/config')
      .query(full);
    expect(res.status).toBe(200);
    expect(res.body.configurations.cluster_size).toBe(20);
    expect(res.body.configurations.global_timeout_ms).toBe(3000);
    expect(res.body.metadata).toEqual(full);
  });

  it('422s a missing coordinate', async () => {
    const { region, ...rest } = full;
    const res = await request(await app())
      .get('/config')
      .query(rest);
    expect(res.status).toBe(422);
    expect(res.body.detail[0].loc).toEqual(['query', 'region']);
  });

  it('422s a project that is not a catalog group', async () => {
    const res = await request(await app())
      .get('/config')
      .query({ ...full, project: 'intruder-app' });
    expect(res.status).toBe(422);
    expect(res.body.detail[0].loc).toEqual(['query', 'project']);
    expect(res.body.detail[0].msg).toContain('intruder-app');
  });

  it('404s when nothing resolves', async () => {
    const res = await request(await app({ nodes: [] }))
      .get('/config')
      .query(full);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      detail: 'No matching configuration metrics located.',
    });
  });
});

describe('GET /naming', () => {
  it('returns the whole dictionary with no coordinates', async () => {
    const res = await request(await app()).get('/naming');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.naming_parts).sort()).toEqual([
      'environment',
      'island',
      'network',
      'region',
      'space',
    ]);
    expect(res.body.metadata).toEqual({
      space: null,
      network: null,
      region: null,
      island: null,
      environment: null,
      project: null,
    });
  });

  it('resolves token maps for the given coordinates', async () => {
    const res = await request(await app())
      .get('/naming')
      .query({ network: 'backbone-net', environment: 'staging' });
    expect(res.body.naming_parts.network).toEqual({ host: 'bb', cname: 'net' });
    expect(res.body.naming_parts.environment).toEqual({
      host: 'stg',
      cname: 'stage',
    });
  });

  it('404s with no naming data', async () => {
    const res = await request(await app({ naming: [] })).get('/naming');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      detail: 'Target translation guidelines missing.',
    });
  });

  it('422s an unknown coordinate', async () => {
    const res = await request(await app())
      .get('/naming')
      .query({ network: 'ghost-net' });
    expect(res.status).toBe(422);
    expect(res.body.detail[0].loc).toEqual(['query', 'network']);
  });
});

describe('GET /nodes', () => {
  it('returns rows for the admin view', async () => {
    const res = await request(await app()).get('/nodes');
    expect(res.status).toBe(200);
    expect(res.body.nodes).toHaveLength(7);
    expect(res.body.naming).toHaveLength(7);
  });

  it('refuses an external token', async () => {
    const res = await request(
      await app({ anonymous: true, verifier: stubVerifier() }),
    )
      .get('/nodes')
      .set('Authorization', 'Bearer good');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ detail: 'Not authenticated' });
  });
  it.each(['/nodes/', '/NODES', '/Nodes?x=1'])(
    'refuses an external token on %s too',
    async path => {
      const res = await request(
        await app({ anonymous: true, verifier: stubVerifier() }),
      )
        .get(path)
        .set('Authorization', 'Bearer good');
      expect(res.status).toBe(401);
    },
  );
});

describe('auth', () => {
  it('401s with no credentials', async () => {
    const res = await request(await app({ anonymous: true })).get('/projects');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ detail: 'Not authenticated' });
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('401s an external token while external auth is off', async () => {
    const res = await request(await app({ anonymous: true }))
      .get('/projects')
      .set('Authorization', 'Bearer good');
    expect(res.status).toBe(401);
  });

  it('accepts a valid external token', async () => {
    const res = await request(
      await app({ anonymous: true, verifier: stubVerifier() }),
    )
      .get('/projects')
      .set('Authorization', 'Bearer good');
    expect(res.status).toBe(200);
  });

  it("returns the verifier's reason for a bad external token", async () => {
    const res = await request(
      await app({ anonymous: true, verifier: stubVerifier() }),
    )
      .get('/projects')
      .set('Authorization', 'Bearer bad');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ detail: 'Invalid token' });
  });

  it('accepts a backstage user token while external auth is enabled', async () => {
    const reject: ExternalVerifier = {
      headerName: 'Authorization',
      verify: async () => ({ ok: false, detail: 'Invalid token' }),
    };
    const res = await request(await app({ verifier: reject }))
      .get('/projects')
      .set('Authorization', mockCredentials.user.header());
    expect(res.status).toBe(200);
  });

  it('honours a custom header name', async () => {
    const a = await app({
      anonymous: true,
      verifier: stubVerifier('X-Auth-Token'),
    });
    expect(
      (await request(a).get('/projects').set('X-Auth-Token', 'Bearer good'))
        .status,
    ).toBe(200);
    expect(
      (await request(a).get('/projects').set('Authorization', 'Bearer good'))
        .status,
    ).toBe(401);
  });
});
