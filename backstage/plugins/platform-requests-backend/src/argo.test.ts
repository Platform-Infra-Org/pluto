import { mockServices } from '@backstage/backend-test-utils';
import {
  ArgoClient,
  ArgoStatusNode,
  ArgoTemplateDef,
  resolveTemplate,
  resolveMap,
  ResolveCtx,
  suspendedNodesOf,
} from './argo';

const ctx: ResolveCtx = {
  requestId: 42,
  resourceName: 'my-bucket',
  resourceType: 'demo-resource',
  requester: 'alice',
  params: { region: 'eu-west-1', size: 10 },
};

describe('resolveTemplate', () => {
  it('resolves every token', () => {
    expect(resolveTemplate('<< requestId >>', ctx)).toBe('42');
    expect(resolveTemplate('<< resourceName >>', ctx)).toBe('my-bucket');
    expect(resolveTemplate('<< resourceType >>', ctx)).toBe('demo-resource');
    expect(resolveTemplate('<< requester >>', ctx)).toBe('alice');
    expect(resolveTemplate('<< paramsJson >>', ctx)).toBe(
      JSON.stringify(ctx.params),
    );
    expect(resolveTemplate('<< params.region >>', ctx)).toBe('eu-west-1');
    expect(resolveTemplate('<< params.size >>', ctx)).toBe('10');
  });

  it('resolves ownerGroup, and to empty when the request has no owning team', () => {
    expect(
      resolveTemplate('<< ownerGroup >>', {
        ...ctx,
        ownerGroup: 'group:default/team-a',
      }),
    ).toBe('group:default/team-a');
    // No owning template was found — the admin-only case. It must resolve to
    // empty rather than to the string 'undefined', which a workflow would
    // happily label a resource with.
    expect(resolveTemplate('<< ownerGroup >>', ctx)).toBe('');
  });

  it('is whitespace-tolerant and handles multiple/embedded tokens', () => {
    expect(resolveTemplate('<<requester>>', ctx)).toBe('alice');
    expect(resolveTemplate('ns-<< resourceType >>-<< requestId >>', ctx)).toBe(
      'ns-demo-resource-42',
    );
  });

  it('resolves resourceData (full JSON + field); empty/absent -> {}', () => {
    const withData: ResolveCtx = {
      ...ctx,
      resourceData: { engine: 'postgres', size: 'large' },
    };
    expect(resolveTemplate('<< resourceData >>', withData)).toBe(
      JSON.stringify(withData.resourceData),
    );
    expect(resolveTemplate('<< resourceData.engine >>', withData)).toBe(
      'postgres',
    );
    // absent -> empty JSON object
    expect(resolveTemplate('<< resourceData >>', ctx)).toBe('{}');
    expect(resolveTemplate('<< resourceData.nope >>', withData)).toBe('');
  });

  it('resolves resourcePath / resourceDataPath (empty when absent)', () => {
    const withPaths: ResolveCtx = {
      ...ctx,
      resourcePath: 'resources/my-bucket.yaml',
      resourceDataPath: 'resources/my-bucket-data.json',
    };
    expect(resolveTemplate('<< resourcePath >>', withPaths)).toBe(
      'resources/my-bucket.yaml',
    );
    expect(resolveTemplate('<< resourceDataPath >>', withPaths)).toBe(
      'resources/my-bucket-data.json',
    );
    expect(resolveTemplate('<< resourcePath >>', ctx)).toBe('');
  });

  it('resolves resourcesJson (array; [] when absent)', () => {
    const withResources = {
      requestId: 1,
      resourceName: 'a, b',
      resourceType: 'git-resource',
      requester: 'sam',
      params: {},
      resources: [
        {
          name: 'a',
          path: 'resources/a.yaml',
          dataPath: 'resources/a-data.json',
          data: { region: 'eu-west-1', tags: ['prod'] },
        },
        { name: 'b', path: '', dataPath: '', data: {} },
      ],
    };
    const out = JSON.parse(
      resolveTemplate('<< resourcesJson >>', withResources as any),
    );
    expect(out).toHaveLength(2);
    expect(out[0].name).toBe('a');
    // A nested object, NOT a JSON string. Verified against a live Argo:
    // `{{item.data}}` substitutes inside a JSON string context, so a string
    // field arrives escaped (`{\"region\":\"eu\"}`) and cannot be piped to jq,
    // while an object field arrives as clean JSON.
    expect(typeof out[0].data).toBe('object');
    expect(out[0].data.region).toBe('eu-west-1');
    expect(out[0].data.tags).toEqual(['prod']);

    const empty = {
      requestId: 1,
      resourceName: 'a',
      resourceType: 't',
      requester: 'sam',
      params: {},
    };
    expect(resolveTemplate('<< resourcesJson >>', empty as any)).toBe('[]');
  });

  it('resolves entity.<path>, including dotted annotation keys', () => {
    const withEntity: ResolveCtx = {
      ...ctx,
      entity: {
        metadata: {
          name: 'my-bucket',
          annotations: { 'platform.io/resource-data': 'dir:data.yaml' },
        },
        spec: { type: 'bucket', owner: 'group:default/team-a', tags: ['a'] },
      },
    };
    expect(resolveTemplate('<< entity.spec.type >>', withEntity)).toBe(
      'bucket',
    );
    expect(resolveTemplate('<< entity.metadata.name >>', withEntity)).toBe(
      'my-bucket',
    );
    // The key is literally `platform.io/resource-data`; a naive dotted walk
    // would look for an object called `platform` and silently return ''.
    expect(
      resolveTemplate(
        '<< entity.metadata.annotations.platform.io/resource-data >>',
        withEntity,
      ),
    ).toBe('dir:data.yaml');
    // Sub-objects and arrays render as JSON, not `[object Object]`.
    expect(resolveTemplate('<< entity.spec.tags >>', withEntity)).toBe('["a"]');
    expect(resolveTemplate('<< entityJson >>', withEntity)).toBe(
      JSON.stringify(withEntity.entity),
    );
    // Missing path, and no entity at all (CREATE), are both ''.
    expect(resolveTemplate('<< entity.spec.nope >>', withEntity)).toBe('');
    expect(resolveTemplate('<< entity.spec.type >>', ctx)).toBe('');
    expect(resolveTemplate('<< entityJson >>', ctx)).toBe('{}');
  });

  it('resolves missing params and unknown tokens to empty string', () => {
    expect(resolveTemplate('<< params.nope >>', ctx)).toBe('');
    expect(resolveTemplate('<< bogus >>', ctx)).toBe('');
    expect(resolveTemplate('plain', ctx)).toBe('plain');
  });

  it('resolveMap resolves all values', () => {
    expect(resolveMap({ a: '<< requester >>', b: 'x' }, ctx)).toEqual({
      a: 'alice',
      b: 'x',
    });
    expect(resolveMap(undefined, ctx)).toEqual({});
  });
});

describe('ArgoClient.submitSpec', () => {
  const cfg = {
    baseUrl: 'http://argo',
    namespace: 'argo',
    defaultTemplate: 'demo-resource',
  };
  const client = () => new ArgoClient(cfg, mockServices.logger.mock());

  const okResponse = () =>
    ({
      ok: true,
      json: async () => ({ metadata: { name: 'wf-1' } }),
    } as Response);

  afterEach(() => jest.restoreAllMocks());

  it('default (no spec): resourceType template, forwarded params, request-id label', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    const res = await client().submitSpec(undefined, ctx);
    expect(res).toEqual({ name: 'wf-1', namespace: 'argo' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://argo/api/v1/workflows/argo/submit');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({
      namespace: 'argo',
      resourceKind: 'WorkflowTemplate',
      resourceName: 'demo-resource',
    });
    // One Argo parameter per request field, and no `request` blob.
    expect(body.submitOptions.parameters).toEqual([
      'region=eu-west-1',
      'size=10',
    ]);
    expect(body.submitOptions.labels).toMatch(/^run_id=[0-9a-f-]{36},platform\.io\/request-id=42$/);
    expect(body.submitOptions.annotations).toBeUndefined();
  });

  it('custom spec: templates values, request-id label always merged in', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    const { namespace } = await client().submitSpec(
      {
        namespace: 'team-<< requester >>',
        workflowTemplate: 'tpl',
        entrypoint: 'create',
        serviceAccount: 'sa',
        parameters: { region: '<< params.region >>' },
        labels: {
          'platform.io/request-id': 'SHOULD-LOSE',
          owner: '<< requester >>',
        },
        annotations: { note: 'for << resourceName >>' },
      },
      ctx,
    );
    expect(namespace).toBe('team-alice');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://argo/api/v1/workflows/team-alice/submit');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.resourceName).toBe('tpl');
    expect(body.submitOptions.entryPoint).toBe('create');
    expect(body.submitOptions.serviceAccount).toBe('sa');
    // Explicit `region` merges over the forwarded one; `size` is forwarded.
    expect(body.submitOptions.parameters).toEqual([
      'region=eu-west-1',
      'size=10',
    ]);
    // request-id keeps its original key position but wins on value (42, not SHOULD-LOSE).
    expect(body.submitOptions.labels).toMatch(
      /^run_id=[0-9a-f-]{36},platform\.io\/request-id=42,owner=alice$/,
    );
    expect(body.submitOptions.annotations).toBe('note=for my-bucket');
  });

  it('forwardParams: false sends only the explicit parameters', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    await client().submitSpec(
      { forwardParams: false, parameters: { data: '<< paramsJson >>' } },
      ctx,
    );
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.submitOptions.parameters).toEqual([
      `data=${JSON.stringify(ctx.params)}`,
    ]);
  });

  it('an explicit parameter overrides the forwarded one of the same name', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    await client().submitSpec({ parameters: { region: 'pinned' } }, ctx);
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.submitOptions.parameters).toEqual(['region=pinned', 'size=10']);
  });

  it('coerces mixed param types and drops a null one', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    await client().submitSpec(undefined, {
      ...ctx,
      params: {
        name: 'b',
        retentionDays: 30,
        versioning: true,
        tags: ['prod'],
        note: null,
      },
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.submitOptions.parameters).toEqual([
      'name=b',
      'retentionDays=30',
      'versioning=true',
      'tags=["prod"]',
    ]);
  });

  it('throws on a param name Argo would misparse, before any submit', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    await expect(
      client().submitSpec(undefined, { ...ctx, params: { 'a=b': 'x' } }),
    ).rejects.toThrow("'a=b'");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no params and no spec: an empty parameter list, not a request blob', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    await client().submitSpec(undefined, { ...ctx, params: {} });
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.submitOptions.parameters).toEqual([]);
  });

  it('falls back to defaultTemplate only when workflowTemplate not pinned', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: async () => 'x',
      } as Response)
      .mockResolvedValueOnce(okResponse());
    // ctx.resourceType 'demo-resource' equals defaultTemplate, so use a type that differs.
    await client().submitSpec(undefined, {
      ...ctx,
      resourceType: 'unknown-type',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(
      (fetchMock.mock.calls[1][1] as RequestInit).body as string,
    );
    expect(second.resourceName).toBe('demo-resource');
  });

  it('routes through the Backstage proxy (auth injected) when proxyPath is set', async () => {
    const deps = {
      discovery: { getBaseUrl: async () => 'http://backstage/api/proxy' },
      auth: {
        getOwnServiceCredentials: async () => ({}),
        getPluginRequestToken: async () => ({ token: 'svc-token' }),
      },
    } as unknown as import('./argo').ArgoDeps;
    const proxied = new ArgoClient(
      { ...cfg, proxyPath: '/argo-workflows' },
      mockServices.logger.mock(),
      deps,
    );
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(okResponse());
    await proxied.submitSpec(undefined, ctx);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'http://backstage/api/proxy/argo-workflows/api/v1/workflows/argo/submit',
    );
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer svc-token',
    });
  });

  it('does NOT fall back when workflowTemplate is pinned; throws on non-OK', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => 'boom',
      } as Response);
    await expect(
      client().submitSpec({ workflowTemplate: 'pinned' }, ctx),
    ).rejects.toThrow('argo submit failed: 500');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('statusFor reads phase, message and output parameters', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            metadata: { name: 'wf-1' },
            status: {
              phase: 'Succeeded',
              outputs: {
                parameters: [
                  { name: 'resource-ref', value: 'my-bucket' },
                  { name: 'other', value: '42' },
                ],
              },
            },
          },
        ],
      }),
    } as Response);
    const s = await client().statusFor(42, 'argo');
    expect(s.phase).toBe('Succeeded');
    expect(s.outputs).toEqual({ 'resource-ref': 'my-bucket', other: '42' });
  });

  // A resubmit copies the request-id label onto a new workflow, so two match the
  // selector. Items are supplied oldest-first here — the order Argo does NOT
  // use — so this fails against a plain items[0].
  it('statusFor picks the newest labelled workflow, whatever order it is listed in', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            metadata: {
              name: 'wf-old',
              creationTimestamp: '2026-08-11T09:00:00Z',
            },
            status: { phase: 'Failed', message: 'failing on purpose' },
          },
          {
            metadata: {
              name: 'wf-new',
              creationTimestamp: '2026-08-12T09:00:00Z',
            },
            status: {
              phase: 'Running',
              outputs: { parameters: [{ name: 'resource-ref', value: 'r' }] },
              nodes: {
                s: {
                  id: 's',
                  displayName: 'gate',
                  type: 'Suspend',
                  phase: 'Running',
                },
              },
            },
          },
          {
            metadata: {
              name: 'wf-child',
              creationTimestamp: '2026-08-13T09:00:00Z',
              labels: { 'platform.io/root-workflow-uid': 'parent-uid' },
            },
            status: { phase: 'Succeeded' },
          },
        ],
      }),
    } as Response);
    const s = await client().statusFor(42, 'argo');
    expect(s.name).toBe('wf-new');
    expect(s.phase).toBe('Running');
    expect(s.outputs).toEqual({ 'resource-ref': 'r' });
    expect(s.suspendedNodes.map(n => n.name)).toEqual(['gate']);
  });

  it('uses the tracked root or its resubmission when other preparation workflows share the request and run IDs', async () => {
    const labels = { 'platform.io/request-id': '42', run_id: 'batch' };
    const root = {
      metadata: {
        name: 'root',
        labels,
        creationTimestamp: '2026-08-11T09:00:00Z',
      },
      status: { phase: 'Running' },
    };
    const preparation = {
      metadata: {
        name: 'preparation',
        labels,
        creationTimestamp: '2026-08-13T09:00:00Z',
      },
      status: { phase: 'Succeeded' },
    };
    const resubmitted = {
      metadata: {
        name: 'resubmitted',
        labels: {
          ...labels,
          'workflows.argoproj.io/resubmitted-from-workflow': 'root',
        },
        creationTimestamp: '2026-08-12T09:00:00Z',
      },
      status: { phase: 'Pending' },
    };
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [preparation, root] })),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [preparation, root, resubmitted] }),
        ),
      );
    await expect(client().statusFor(42, 'argo', 'root')).resolves.toMatchObject(
      { name: 'root', phase: 'Running' },
    );
    await expect(client().statusFor(42, 'argo', 'root')).resolves.toMatchObject(
      { name: 'resubmitted', phase: 'Pending' },
    );
  });

  // An item with no creationTimestamp must not throw or shadow a good one.
  it('statusFor tolerates a missing creationTimestamp', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          { metadata: { name: 'wf-undated' }, status: { phase: 'Failed' } },
          {
            metadata: {
              name: 'wf-dated',
              creationTimestamp: '2026-08-12T09:00:00Z',
            },
            status: { phase: 'Running' },
          },
        ],
      }),
    } as Response);
    const s = await client().statusFor(42, 'argo');
    expect(s.name).toBe('wf-dated');
  });
});

describe('ArgoClient.workflowGraphFor', () => {
  const client = new ArgoClient(
    { baseUrl: 'http://argo', namespace: 'argo', defaultTemplate: 'demo' },
    mockServices.logger.mock(),
  );
  const ok = (body: unknown) =>
    ({ ok: true, json: async () => body } as Response);
  const root = {
    metadata: { uid: 'root-uid' },
    status: {
      phase: 'Running',
      nodes: {
        dispatcher: {
          id: 'dispatcher',
          name: 'root.dispatcher',
          displayName: 'dispatcher',
          children: ['next'],
        },
      },
    },
  };
  const labels = { 'platform.io/root-workflow-uid': 'root-uid' };

  afterEach(() => jest.restoreAllMocks());

  it('joins parallel children and nested provisioning by root UID and launching step', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(ok(root))
      .mockResolvedValueOnce(
        ok({
          items: [
            {
              metadata: {
                name: 'resource',
                uid: 'resource-uid',
                labels,
                annotations: { 'platform.io/parent-node': 'mass-generic-run' },
                ownerReferences: [
                  {
                    uid: 'split-a-uid',
                    kind: 'Workflow',
                    apiVersion: 'argoproj.io/v1alpha1',
                  },
                ],
              },
              status: { phase: 'Failed', compressedNodes: 'compressed' },
            },
            {
              metadata: {
                name: 'split-b',
                uid: 'split-b-uid',
                labels,
                annotations: { 'platform.io/parent-node': 'root.dispatcher' },
              },
            },
            {
              metadata: {
                name: 'split-a',
                uid: 'split-a-uid',
                labels,
                annotations: { 'platform.io/parent-node': 'dispatcher' },
              },
              status: { nodes: { launch: { id: 'mass-generic-run' } } },
            },
            {
              metadata: {
                name: 'other-run',
                uid: 'other-uid',
                labels: { 'platform.io/root-workflow-uid': 'other-root-uid' },
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        ok({
          metadata: {
            uid: 'resource-uid',
            annotations: { 'platform.io/parent-node': 'mass-generic-run' },
          },
          status: {
            phase: 'Failed',
            nodes: { create: { id: 'create', phase: 'Failed' } },
          },
        }),
      );

    const graph = await client.workflowGraphFor('root', 'resources');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://argo/api/v1/workflows/resources/root',
      'http://argo/api/v1/workflows/resources?listOptions.labelSelector=platform.io%2Froot-workflow-uid%3Droot-uid',
      'http://argo/api/v1/workflows/resources/resource',
    ]);
    // A hung Argo connection must fail the read, not stall the request page.
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
    expect(graph.nodes[0]).toMatchObject({
      name: 'dispatcher',
      children: ['next'],
    });
    expect(graph.childWorkflows).toMatchObject([
      { name: 'split-a', parentName: 'root', parentNodeId: 'dispatcher' },
      {
        name: 'split-b',
        parentName: 'root',
        parentNodeId: 'dispatcher',
        nodes: [],
      },
      {
        name: 'resource',
        phase: 'Failed',
        parentName: 'split-a',
        parentNodeId: 'mass-generic-run',
        nodes: [{ id: 'create', phase: 'Failed' }],
      },
    ]);
  });

  it('marks a child replaced when its launching step was re-run after it was created', async () => {
    const launched = (name: string, creationTimestamp: string) => ({
      metadata: {
        name,
        uid: `${name}-uid`,
        creationTimestamp,
        labels,
        annotations: { 'platform.io/parent-node': 'root.migrate' },
      },
      status: { phase: name === 'old' ? 'Failed' : 'Succeeded' },
    });
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        ok({
          metadata: { uid: 'root-uid' },
          status: {
            nodes: {
              migrate: {
                id: 'migrate',
                name: 'root.migrate',
                // Argo restamps the node when a retry re-runs it.
                startedAt: '2026-12-07T10:41:05Z',
              },
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        ok({
          items: [
            launched('old', '2026-12-07T10:29:52Z'),
            launched('new', '2026-12-07T10:41:10Z'),
          ],
        }),
      );

    const { childWorkflows } = await client.workflowGraphFor('root');
    expect(childWorkflows).toMatchObject([
      { name: 'old', parentNodeId: 'migrate', replaced: true },
      { name: 'new', parentNodeId: 'migrate' },
    ]);
    expect(childWorkflows?.[1].replaced).toBeUndefined();
  });

  it('keeps the root graph when the child lookup fails', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(ok(root))
      .mockResolvedValueOnce({ ok: false, status: 403 } as Response);

    expect(await client.workflowGraphFor('root')).toMatchObject({
      phase: 'Running',
      nodes: [{ id: 'dispatcher' }],
      childWorkflowsUnavailable: true,
    });
  });

  it('accepts an empty Argo list for a single workflow', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(ok(root))
      .mockResolvedValueOnce(ok({ items: null }));

    expect(await client.workflowGraphFor('root')).toEqual({
      name: 'root',
      phase: 'Running',
      nodes: [{ id: 'dispatcher', name: 'dispatcher', children: ['next'] }],
      childWorkflows: [],
    });
  });

  it.each([2, 6])(
    'groups %i additional workflows by their shared run_id',
    async count => {
      const runId = 'mass-create-linux-virtual-machine-hp96w';
      const labeledRoot = {
        ...root,
        metadata: {
          ...root.metadata,
          name: runId,
          labels: { run_id: runId, 'platform.io/request-id': '42' },
        },
      };
      const children = Array.from({ length: count }, (_, index) => ({
        metadata: {
          name: `provision-linux-${index + 1}`,
          uid: `child-${index + 1}-uid`,
          labels: {
            run_id: runId,
            ...(index === 0 && { 'platform.io/request-id': '42' }),
          },
        },
        status: { phase: 'Running' },
      }));
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(ok(labeledRoot))
        .mockResolvedValueOnce(ok({ items: [] }))
        .mockResolvedValueOnce(
          ok({
            items: [
              labeledRoot,
              ...children,
              {
                metadata: {
                  name: 'different-run',
                  uid: 'unrelated-uid',
                  labels: { run_id: 'mass-create-linux-virtual-machine-other' },
                },
              },
              {
                metadata: {
                  name: 'different-request',
                  uid: 'unrelated-request-uid',
                  labels: { run_id: runId, 'platform.io/request-id': '99' },
                },
              },
            ],
          }),
        );

      const graph = await client.workflowGraphFor(runId);

      expect(graph).toMatchObject({ requestIdLabel: '42', runId });
      expect(fetchMock).toHaveBeenCalledWith(
        `http://argo/api/v1/workflows/argo?listOptions.labelSelector=run_id%3D${runId}`,
        expect.anything(),
      );
      expect(graph.childWorkflows).toEqual(
        children.map(({ metadata, status }) => ({
          name: metadata.name,
          uid: metadata.uid,
          requestIdLabel: metadata.labels['platform.io/request-id'],
          phase: status.phase,
          nodes: [],
          parentName: runId,
        })),
      );
    },
  );
});

describe('ArgoClient failed pod logs', () => {
  const client = new ArgoClient(
    { baseUrl: 'http://argo', namespace: 'argo', defaultTemplate: 'demo' },
    mockServices.logger.mock(),
  );

  afterEach(() => jest.restoreAllMocks());

  it('uses the Argo v2 name for a failed pod using a templateRef', async () => {
    const root = { metadata: { uid: 'root-uid' } };
    const child = {
      metadata: {
        name: 'create-vm-hp96w',
        uid: 'child-uid',
        labels: { 'platform.io/root-workflow-uid': 'root-uid' },
        annotations: { 'workflows.argoproj.io/pod-name-format': 'v2' },
      },
      status: {
        phase: 'Failed',
        nodes: {
          failed: {
            id: 'create-vm-hp96w-2810044812',
            name: 'create-vm-hp96w.prepare.create(0)',
            type: 'Pod',
            phase: 'Failed',
            templateRef: { template: 'provision' },
          },
        },
      },
    };
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(root)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [child] })));

    const graph = await client.workflowGraphFor('root');
    expect(graph.childWorkflows?.[0].nodes[0].podName).toBe(
      'create-vm-hp96w-provision-2810044812',
    );
  });

  it('reads only the selected pod from Argo log frames', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(
          [
            JSON.stringify({
              result: { podName: 'failed-pod', content: 'first line' },
            }),
            JSON.stringify({
              result: { podName: 'different-pod', content: 'unrelated' },
            }),
            JSON.stringify({
              result: { podName: 'failed-pod', content: 'second line' },
            }),
          ].join('\n'),
        ),
      );
    await expect(
      client.podLogsFor('create-vm', 'failed-pod', 'vm'),
    ).resolves.toBe('first line\nsecond line');
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/v1/workflows/vm/create-vm/log');
    expect(url.searchParams.get('podName')).toBe('failed-pod');
    expect(url.searchParams.get('logOptions.follow')).toBe('false');
  });

  it('calls Argo retry for the selected workflow with successful steps retained', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        metadata: { name: 'delete-db', uid: 'original-uid' },
        status: { phase: 'Running' },
      })),
    );
    await expect(client.retryWorkflow('delete-db', 'resources', 'original-uid')).resolves.toBe('Running');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://argo/api/v1/workflows/resources/delete-db/retry');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({
      namespace: 'resources',
      name: 'delete-db',
      restartSuccessful: false,
    });
  });
  it('rejects a retry response for a replacement workflow with the same name', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        metadata: { name: 'delete-db', uid: 'replacement-uid' },
        status: { phase: 'Running' },
      })),
    );
    await expect(
      client.retryWorkflow('delete-db', 'resources', 'original-uid'),
    ).rejects.toThrow('Argo returned a different Workflow after retry');
  });

});

describe('suspendedNodesOf', () => {
  // Shaped like a real status.nodes map, including the trap: a suspended node
  // reports phase Running, exactly like a busy container step.
  const nodes = {
    a: { id: 'a', displayName: 'provision', type: 'Pod', phase: 'Running' },
    b: {
      id: 'b',
      displayName: 'approve-plan',
      type: 'Suspend',
      phase: 'Running',
      templateName: 'approve',
      message: 'Review the plan',
      inputs: {
        parameters: [
          { name: 'plan', value: '3 to add, 0 to destroy' },
          { name: 'cost', value: '$41/mo' },
        ],
      },
      outputs: {
        parameters: [
          {
            name: 'decision',
            description: 'Go or no-go',
            enum: ['approve', 'reject'],
            valueFrom: { supplied: {} },
          },
          { name: 'ticket', default: 'none', valueFrom: { supplied: {} } },
          { name: 'computed', value: 'not-supplied' },
        ],
      },
    },
    c: {
      id: 'c',
      displayName: 'earlier-gate',
      type: 'Suspend',
      phase: 'Succeeded',
    },
  };

  it('finds a suspend node that is waiting', () => {
    const found = suspendedNodesOf(nodes);
    expect(found.map(n => n.id)).toEqual(['b']);
    expect(found[0].name).toBe('approve-plan');
    expect(found[0].message).toBe('Review the plan');
  });

  it('ignores a suspend node that has already been resumed', () => {
    // Succeeded, not Running — it was released earlier in the run.
    expect(suspendedNodesOf(nodes).some(n => n.id === 'c')).toBe(false);
  });

  it('ignores a running step that is not a suspend', () => {
    expect(suspendedNodesOf(nodes).some(n => n.id === 'a')).toBe(false);
  });

  it('carries the inputs the approver has to read', () => {
    expect(suspendedNodesOf(nodes)[0].inputs).toEqual([
      { name: 'plan', value: '3 to add, 0 to destroy' },
      { name: 'cost', value: '$41/mo' },
    ]);
  });

  it('offers only the outputs the step asked to be supplied', () => {
    // `computed` has a value and no `supplied`, so Argo would reject setting it.
    expect(suspendedNodesOf(nodes)[0].suppliedOutputs.map(o => o.name)).toEqual(
      ['decision', 'ticket'],
    );
  });

  it('reads the field description and choices off the step itself', () => {
    const [decision] = suspendedNodesOf(nodes)[0].suppliedOutputs;
    expect(decision.description).toBe('Go or no-go');
    expect(decision.enum).toEqual(['approve', 'reject']);
  });

  it('treats a declared default as "answer optional"', () => {
    // Argo resumes without a value when the parameter has a default, so the
    // absence of one is the workflow author saying the answer is required.
    const [decision, ticket] = suspendedNodesOf(nodes)[0].suppliedOutputs;
    expect(decision.required).toBe(true);
    expect(ticket).toEqual({
      name: 'ticket',
      default: 'none',
      required: false,
    });
  });

  it('is empty for a workflow with no nodes at all', () => {
    expect(suspendedNodesOf(undefined)).toEqual([]);
  });

  it('leaves approverGroup undefined when no workflow is passed', () => {
    expect(suspendedNodesOf(nodes)[0].approverGroup).toBeUndefined();
  });
});

/**
 * The approver group lives on the *template*, not on the status node, and this
 * is the trimmed body of a real workflow fetched from a live argo-server on
 * 2026-08-16 — three suspend steps waiting at once, two of them annotated.
 *
 * What it pins, and what was verified rather than assumed: a step referenced
 * from a `WorkflowTemplate` leaves `spec.templates` EMPTY and its definition
 * turns up in `status.storedTemplates`, under a namespaced key
 * (`namespaced/approver-probe/approve-schema`) whose value carries the bare
 * template name that the node's `templateName` matches.
 */
type ProbeWorkflow = {
  metadata?: { name?: string; namespace?: string };
  spec?: { templates?: ArgoTemplateDef[] };
  status: {
    phase?: string;
    storedTemplates?: Record<string, ArgoTemplateDef & Record<string, unknown>>;
    nodes: Record<string, ArgoStatusNode>;
  };
};

const OBSERVED_WORKFLOW: ProbeWorkflow = {
  metadata: { name: 'approver-probe-rjzqk', namespace: 'argo' },
  spec: { templates: [] },
  status: {
    phase: 'Running',
    storedTemplates: {
      'namespaced/approver-probe/approve-cost': {
        name: 'approve-cost',
        metadata: {
          annotations: {
            'platform.io/approver-group': 'group:default/finance',
          },
        },
        suspend: {},
      },
      'namespaced/approver-probe/approve-plain': {
        name: 'approve-plain',
        metadata: {},
        suspend: {},
      },
      'namespaced/approver-probe/approve-schema': {
        name: 'approve-schema',
        metadata: {
          annotations: { 'platform.io/approver-group': 'group:default/dba' },
        },
        outputs: {
          parameters: [
            {
              name: 'decision',
              valueFrom: { supplied: {} },
              enum: ['apply', 'skip'],
              description: 'Apply or skip.',
            },
          ],
        },
        suspend: {},
      },
    },
    nodes: {
      'approver-probe-rjzqk': {
        id: 'approver-probe-rjzqk',
        name: 'approver-probe-rjzqk',
        displayName: 'approver-probe-rjzqk',
        type: 'Steps',
        templateName: 'main',
        phase: 'Running',
      },
      'approver-probe-rjzqk-2643071534': {
        id: 'approver-probe-rjzqk-2643071534',
        name: 'approver-probe-rjzqk[0]',
        displayName: '[0]',
        type: 'StepGroup',
        phase: 'Running',
      },
      'approver-probe-rjzqk-1913047759': {
        id: 'approver-probe-rjzqk-1913047759',
        name: 'approver-probe-rjzqk[0].gate-cost',
        displayName: 'gate-cost',
        type: 'Suspend',
        templateName: 'approve-cost',
        phase: 'Running',
      },
      'approver-probe-rjzqk-308677626': {
        id: 'approver-probe-rjzqk-308677626',
        name: 'approver-probe-rjzqk[0].gate-plain',
        displayName: 'gate-plain',
        type: 'Suspend',
        templateName: 'approve-plain',
        phase: 'Running',
      },
      'approver-probe-rjzqk-414001129': {
        id: 'approver-probe-rjzqk-414001129',
        name: 'approver-probe-rjzqk[0].gate-schema',
        displayName: 'gate-schema',
        type: 'Suspend',
        templateName: 'approve-schema',
        phase: 'Running',
        outputs: {
          parameters: [
            {
              name: 'decision',
              valueFrom: { supplied: {} },
              enum: ['apply', 'skip'],
              description: 'Apply or skip.',
            },
          ],
        },
      },
    },
  },
};

describe('suspendedNodesOf: platform.io/approver-group', () => {
  const byName = (wf: ProbeWorkflow) =>
    Object.fromEntries(
      suspendedNodesOf(wf.status.nodes, wf).map(n => [n.name, n.approverGroup]),
    );

  it('resolves each gate to its own group, off storedTemplates', () => {
    // Per node, not per workflow: this one waits on two teams at once.
    expect(byName(OBSERVED_WORKFLOW)).toEqual({
      'gate-schema': 'group:default/dba',
      'gate-cost': 'group:default/finance',
      'gate-plain': undefined,
    });
  });

  it('reads an inline template from spec.templates too', () => {
    const inline = {
      ...OBSERVED_WORKFLOW,
      spec: {
        templates: [
          {
            name: 'approve-plain',
            metadata: {
              annotations: {
                'platform.io/approver-group': 'group:default/sre',
              },
            },
          },
        ],
      },
      status: { ...OBSERVED_WORKFLOW.status, storedTemplates: {} },
    };
    expect(byName(inline)['gate-plain']).toBe('group:default/sre');
  });

  it('keeps an empty annotation empty rather than dropping it', () => {
    // '' is admin-only and undefined is owner-may-resume, so the read path may
    // never collapse one into the other.
    const broken = {
      ...OBSERVED_WORKFLOW,
      status: {
        ...OBSERVED_WORKFLOW.status,
        storedTemplates: {
          'namespaced/approver-probe/approve-plain': {
            name: 'approve-plain',
            metadata: { annotations: { 'platform.io/approver-group': '' } },
          },
        },
      },
    };
    expect(byName(broken)['gate-plain']).toBe('');
  });

  it('still refuses to call a finished suspend step a waiting one', () => {
    const done = {
      ...OBSERVED_WORKFLOW,
      status: {
        ...OBSERVED_WORKFLOW.status,
        nodes: Object.fromEntries(
          Object.entries(OBSERVED_WORKFLOW.status.nodes).map(([k, n]) => [
            k,
            { ...n, phase: 'Succeeded' },
          ]),
        ),
      },
    };
    expect(suspendedNodesOf(done.status.nodes, done)).toEqual([]);
  });
});

describe('registry origin and payload contract', () => {
  afterEach(() => jest.restoreAllMocks());
  it('resolves the exact registry snapshot through requestJson', () => {
    const payload = { children: { resource_id: 'vm1' }, configured: false };
    expect(
      resolveTemplate('<< requestJson >>', {
        ...ctx,
        params: {},
        resourceData: { wrong: 'Git' },
        requestJson: payload,
      }),
    ).toBe(JSON.stringify(payload));
  });
  it('reads only origin metadata for source correlation', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          metadata: {
            name: 'create-postgres-abc',
            namespace: 'argo',
            uid: 'uid',
            labels: { 'platform.io/request-id': '123' },
          },
          spec: {
            arguments: {
              parameters: [{ name: 'secret', value: 'do-not-return' }],
            },
          },
        }),
      } as Response);
    const client = new ArgoClient(
      { baseUrl: 'http://argo', namespace: 'argo', defaultTemplate: 'default' },
      mockServices.logger.mock(),
    );
    const origin = await client.originFor('create-postgres-abc');
    expect(origin).toEqual({
      workflowName: 'create-postgres-abc',
      namespace: 'argo',
      uid: 'uid',
      requestId: 123,
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://argo/api/v1/workflows/argo/create-postgres-abc',
    );
    expect(JSON.stringify(origin)).not.toContain('do-not-return');
  });
});

it('preserves null as the manual request-json value', () => {
  expect(
    resolveTemplate('<< requestJson >>', { ...ctx, requestJson: null }),
  ).toBe('null');
});
