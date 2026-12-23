import { BackstageClient } from './backstageClient';
import { fakeTransport, status } from './testTransport';

const sampleSchema = {
  title: 'Demo Resource',
  steps: [
    {
      title: 'Resource details',
      schema: {
        required: ['resourceName', 'region'],
        properties: {
          resourceName: { type: 'string', title: 'Name' },
          region: {
            type: 'string',
            'ui:field': 'DynamicSelect',
            'ui:options': { proxyPath: '/demo-options/regions' },
          },
          valuesFile: { type: 'string', 'ui:field': 'PlatformFile' },
        },
      },
    },
  ],
};
const calls: string[] = [];
const transport = fakeTransport(url => {
  calls.push(url.pathname + url.search);
  if (url.pathname.endsWith('/entities/by-query')) {
    const cursor = url.searchParams.get('cursor');
    return cursor
      ? {
          items: [
            {
              kind: 'Template',
              metadata: { name: 'future-template', title: 'Future Template' },
              spec: { type: 'service' },
            },
          ],
          pageInfo: {},
        }
      : {
          items: [
            {
              kind: 'Template',
              metadata: {
                name: 'demo-resource',
                title: 'Demo Resource',
                description: 'Provision a demo resource',
                tags: ['demo'],
                namespace: 'default',
              },
              spec: { owner: 'payments', type: 'demo' },
            },
          ],
          pageInfo: { nextCursor: 'page-two' },
        };
  }
  if (url.pathname.includes('/entities/by-name/template/'))
    return { kind: 'Template', metadata: { name: 'demo-resource' } };
  if (url.pathname.endsWith('/parameter-schema')) return sampleSchema;
  if (url.pathname === '/api/proxy/demo-options/regions')
    return [{ value: 'eu-west-1', label: 'Ireland' }];
  return status(404);
});
const client = new BackstageClient({
  transport,
  allowedProxyPrefixes: ['/demo-options/'],
});

test('Catalog pagination includes newly added templates without changing code', async () => {
  const r = await client.listTemplates();
  expect(r.templates.length).toBe(2);
  expect(r.templates[1].ref).toBe('template:default/future-template');
});

test('Keyword search returns matching templates', async () => {
  const r = await client.listTemplates({ query: 'demo' });
  expect(r.templates.map(x => x.ref)).toStrictEqual([
    'template:default/demo-resource',
  ]);
});

test('Live schema reveals required fields and custom ui extensions', async () => {
  const r = await client.getTemplateSchema('template:default/demo-resource');
  expect(r.steps[0].schema.required).toStrictEqual(['resourceName', 'region']);
  expect(r.steps[0].schema.properties.valuesFile['ui:field']).toBe(
    'PlatformFile',
  );
});

test('DynamicSelect resolves schema-defined proxy endpoint', async () => {
  const r = await client.resolveDynamicOptions({
    templateRef: 'template:default/demo-resource',
    fieldName: 'region',
  });
  expect(r.options[0].value).toBe('eu-west-1');
  expect(calls.some(x => x.startsWith('/api/proxy/demo-options/regions'))).toBe(
    true,
  );
});

test('Unsafe/unknown template refs and non-dynamic fields cannot initiate calls', async () => {
  await expect(
    client.getTemplateSchema('template:../../secrets'),
  ).rejects.toThrow(/Use template/);
  await expect(
    client.resolveDynamicOptions({
      templateRef: 'template:default/demo-resource',
      fieldName: 'valuesFile',
    }),
  ).rejects.toThrow(/not DynamicSelect/);
});

test('Allowlist blocks unapproved proxy paths', async () => {
  const blocked = new BackstageClient({
    transport,
    allowedProxyPrefixes: ['/only-approved/'],
  });
  await expect(
    blocked.resolveDynamicOptions({
      templateRef: 'template:default/demo-resource',
      fieldName: 'region',
    }),
  ).rejects.toThrow(/not in aiChat.tools.proxyAllowlist/);
});

test('Only Backstage API paths reach the transport', async () => {
  const seen: string[] = [];
  const guarded = new BackstageClient({
    transport: async path => {
      seen.push(path);
      return {};
    },
  });
  await expect(guarded.json('http://evil.example/api/x')).rejects.toThrow(
    'Only Backstage API paths are allowed',
  );
  expect(seen).toStrictEqual([]);
});
