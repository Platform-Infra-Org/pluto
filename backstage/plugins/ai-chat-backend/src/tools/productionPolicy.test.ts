import { createTemplatePolicy, canonicalTemplateRef } from './templatePolicy';
import { safeSchemaForModel } from './schemaSafety';
import { schemaRevision } from './schemaRevision';
import { BackstageClient } from './backstageClient';
import { fakeTransport, status } from './testTransport';

test('default policy is dynamic Catalog, validates refs and has no demo allowlist', () => {
  const policy = createTemplatePolicy();
  expect(policy.dataMode).toBe('catalog');
  expect(policy.assert('template:team/new-template')).toBe(
    'template:team/new-template',
  );
  expect((policy as Record<string, unknown>).refs).toBe(undefined);
  for (const ref of [
    'template:../hi',
    'template:default/__proto__/bad',
    'template:default/foo,template:default/bar',
  ])
    expect(() => canonicalTemplateRef(ref)).toThrow();
});
test('model-facing schema strips credentials and sensitive defaults recursively', () => {
  const schema = {
    steps: [
      {
        schema: {
          properties: {
            key: {
              type: 'string',
              'ui:field': 'PlatformSecret',
              default: 'secret123',
              examples: ['secret123'],
              description: 'help',
            },
            password: {
              type: 'string',
              default: 'private-value',
              description: 'do-not-show',
            },
            region: {
              type: 'string',
              'ui:options': {
                proxyPath: '/demo-options/x',
                headers: { Authorization: 'Bearer secret123' },
                api_key: 'secret123',
              },
            },
          },
        },
      },
    ],
    token: 'secret123',
  };
  const safe = safeSchemaForModel(schema);
  expect(safe.steps[0].schema.properties.key.default).toBe(undefined);
  expect(safe.steps[0].schema.properties.password['x-ai-sensitive']).toBe(true);
  expect(safe.steps[0].schema.properties.password.default).toBe(undefined);
  expect(safe.steps[0].schema.properties.password.description).toBe(undefined);
  expect(safe.steps[0].schema.properties.key['x-ai-sensitive']).toBe(true);
  expect(safe.steps[0].schema.properties.region['ui:options'].proxyPath).toBe(
    '/demo-options/x',
  );
  expect(JSON.stringify(safe)).not.toMatch(
    /secret123|private-value|do-not-show/,
  );
});
test('approved Catalog discovery is scoped per user and does not list global Catalog', async () => {
  const seen: string[] = [];
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      seen.push(url.pathname);
      if (url.pathname.endsWith('/private')) return status(403);
      if (url.pathname.endsWith('/gone')) return status(404);
      const name = url.pathname.split('/').at(-1);
      return {
        kind: 'Template',
        metadata: { name, title: `Approved ${name}`, namespace: 'default' },
        spec: { type: 'service' },
      };
    }),
  });
  const refs = [
    'template:default/private',
    'template:default/visible',
    'template:default/gone',
  ];
  const result = await client.listApprovedTemplates(refs, {
    query: 'approved',
  });
  expect(result.templates.map(t => t.ref)).toStrictEqual([
    'template:default/visible',
  ]);
  expect(result.matched).toBe(1);
  expect(seen.every(url => url.includes('/entities/by-name/'))).toBe(true);
});

test('stable SHA256 revisions remain unchanged when object key order changes', () => {
  const a = {
    steps: [
      { schema: { type: 'object', properties: { name: { type: 'string' } } } },
    ],
    title: 'test',
  };
  const b = {
    title: 'test',
    steps: [
      { schema: { properties: { name: { type: 'string' } }, type: 'object' } },
    ],
  };
  expect(schemaRevision(a)).toBe(schemaRevision(b));
  expect(schemaRevision(a)).not.toBe(
    schemaRevision({ ...a, title: 'updated' }),
  );
});
