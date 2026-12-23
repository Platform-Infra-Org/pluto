import { BackstageClient } from './backstageClient';
import { schemaToFormPlan } from './formSchema';
import { fakeTransport, status } from './testTransport';

const tree = {
  coordinates: [
    {
      value: 'space-a',
      label: 'Space A',
      children: [
        {
          value: 'network-a',
          label: 'Network A',
          children: [
            {
              value: 'eu-west-1',
              label: 'Europe',
              children: [
                {
                  value: 'island-a',
                  label: 'Island A',
                  children: [
                    { value: 'dev', label: 'Development' },
                    { value: 'prod', label: 'Production' },
                  ],
                },
              ],
            },
          ],
        },
        { value: 'network-b', label: 'Network B', children: [] },
      ],
    },
    { value: 'space-b', label: 'Space B', children: [] },
  ],
};

const coordinateSchema = {
  title: 'Coordinates (demo)',
  steps: [
    {
      title: 'Where should it live?',
      schema: {
        required: ['metadata'],
        properties: {
          metadata: {
            type: 'object',
            title: 'Coordinates',
            required: ['space', 'network', 'region', 'island', 'environment'],
            properties: Object.fromEntries(
              ['space', 'network', 'region', 'island', 'environment'].map(
                (name, i, fields) => [
                  name,
                  {
                    type: 'string',
                    title: name,
                    'ui:field': 'DynamicSelect',
                    'ui:options': {
                      proxyPath: '/demo-options/coordinate-tree',
                      treePath: 'coordinates',
                      ...(i ? { dependsOn: fields.slice(0, i) } : {}),
                    },
                  },
                ],
              ),
            ),
          },
        },
      },
    },
  ],
};

const demoSchema = {
  title: 'Demo Resource',
  steps: [
    {
      title: 'Resource details',
      schema: {
        required: ['resourceName', 'region'],
        properties: {
          resourceName: { type: 'string' },
          region: {
            type: 'string',
            'ui:field': 'DynamicSelect',
            'ui:options': { proxyPath: '/demo-options/regions' },
          },
          valuesFile: {
            type: 'string',
            'ui:field': 'PlatformFile',
            'ui:options': { accept: '.yaml,.yml,.json' },
          },
        },
      },
    },
  ],
};

const postgresSchema = {
  title: 'Postgres',
  steps: [
    {
      title: 'Credentials',
      schema: {
        properties: {
          apiKey: {
            type: 'string',
            default: 'must-not-leak',
            'ui:field': 'PlatformSecret',
          },
        },
      },
    },
  ],
};

let endpointCalls: { path: string }[] = [];
function makeClient() {
  endpointCalls = [];
  return new BackstageClient({
    allowedProxyPrefixes: ['/demo-options/'],
    transport: fakeTransport(url => {
      endpointCalls.push({ path: url.pathname });
      if (url.pathname.includes('/entities/by-name/template/'))
        return { kind: 'Template' };
      if (url.pathname.endsWith('/parameter-schema')) {
        if (url.pathname.includes('coordinate-demo')) return coordinateSchema;
        return url.pathname.includes('postgres') ? postgresSchema : demoSchema;
      }
      if (url.pathname === '/api/proxy/demo-options/coordinate-tree')
        return tree;
      if (url.pathname === '/api/proxy/demo-options/regions')
        return [{ value: 'eu-west-1', label: 'Ireland' }];
      return status(404);
    }),
  });
}
const values = (r: { options: { value: string }[] }) =>
  r.options.map(x => x.value);

test('form plan exposes nested required fields and valid sibling dependencies', async () => {
  const client = makeClient();
  const r = await client.describeTemplateForm(
    'template:default/coordinate-demo',
  );
  expect(r.title).toBe('Coordinates (demo)');
  const env = r.fields.find(x => x.path === 'metadata.environment');
  expect(env.required).toBe(true);
  expect(env.dependsOn).toStrictEqual([
    'metadata.space',
    'metadata.network',
    'metadata.region',
    'metadata.island',
  ]);
  expect(env.dynamic.treePath).toBe('coordinates');
  expect(r.fields.length).toBe(6);
});

test('form plan returns required, optional and special PlatformFile fields', () => {
  const r = schemaToFormPlan({
    templateRef: 'template:default/demo-resource',
    ...demoSchema,
  });
  expect(r.fields.find(x => x.path === 'resourceName').required).toBe(true);
  expect(r.fields.find(x => x.path === 'valuesFile').required).toBe(false);
  expect(r.fields.find(x => x.path === 'valuesFile').requiresAdapter).toBe(
    true,
  );
});

test('form plan must not include secret default values', () => {
  const r = schemaToFormPlan({
    templateRef: 'template:default/provision-postgres',
    ...postgresSchema,
  });
  const field = r.fields.find(x => x.path === 'apiKey');
  expect(field.sensitive).toBe(true);
  expect('default' in field).toBe(false);
});

test('old flat DynamicSelect continues working', async () => {
  const client = makeClient();
  const r = await client.resolveDynamicOptions({
    templateRef: 'template:default/demo-resource',
    fieldName: 'region',
  });
  expect(r.options[0].value).toBe('eu-west-1');
});

test('nested DynamicSelect lists root choices and stops when parents missing', async () => {
  const client = makeClient();
  const ref = 'template:default/coordinate-demo';
  const root = await client.resolveDynamicOptions({
    templateRef: ref,
    fieldName: 'metadata.space',
  });
  expect(values(root)).toStrictEqual(['space-a', 'space-b']);
  const waiting = await client.resolveDynamicOptions({
    templateRef: ref,
    fieldName: 'metadata.network',
  });
  expect(waiting.needsInput).toBe(true);
  expect(waiting.missingDependencies).toStrictEqual(['metadata.space']);
  expect(
    endpointCalls.filter(
      x => x.path === '/api/proxy/demo-options/coordinate-tree',
    ).length,
  ).toBe(1);
});

test('nested DynamicSelect selects right descendants, no cross-branch leak', async () => {
  const client = makeClient();
  const ref = 'template:default/coordinate-demo';
  const network = await client.resolveDynamicOptions({
    templateRef: ref,
    fieldName: 'metadata.network',
    selectedValues: { 'metadata.space': 'space-a' },
  });
  expect(values(network)).toStrictEqual(['network-a', 'network-b']);
  const region = await client.resolveDynamicOptions({
    templateRef: ref,
    fieldName: 'metadata.region',
    selectedValues: {
      'metadata.space': 'space-a',
      'metadata.network': 'network-a',
    },
  });
  expect(values(region)).toStrictEqual(['eu-west-1']);
  await expect(
    client.resolveDynamicOptions({
      templateRef: ref,
      fieldName: 'metadata.region',
      selectedValues: {
        'metadata.space': 'space-b',
        'metadata.network': 'network-a',
      },
    }),
  ).rejects.toThrow(/not valid for the current parent/);
});

test('nested paths cannot bypass schema allowlist or select special fields', async () => {
  const client = makeClient();
  await expect(
    client.resolveDynamicOptions({
      templateRef: 'template:default/coordinate-demo',
      fieldName: 'metadata.nope',
    }),
  ).rejects.toThrow(/not declared/);
  await expect(
    client.resolveDynamicOptions({
      templateRef: 'template:default/coordinate-demo',
      fieldName: 'metadata..space',
    }),
  ).rejects.toThrow(/Invalid field path/);
  const blocked = new BackstageClient({
    allowedProxyPrefixes: ['/other/'],
    transport: fakeTransport(url =>
      url.pathname.includes('/by-name/')
        ? { kind: 'Template' }
        : coordinateSchema,
    ),
  });
  await expect(
    blocked.resolveDynamicOptions({
      templateRef: 'template:default/coordinate-demo',
      fieldName: 'metadata.space',
    }),
  ).rejects.toThrow(/not in aiChat.tools.proxyAllowlist/);
});

test('unsupported backend tree shapes fail closed with adapter explanation', async () => {
  const client = new BackstageClient({
    allowedProxyPrefixes: ['/demo-options/'],
    transport: fakeTransport(url => {
      if (url.pathname.includes('/parameter-schema')) return coordinateSchema;
      return url.pathname.includes('/by-name/')
        ? { kind: 'Template' }
        : { coordinates: true };
    }),
  });
  await expect(
    client.resolveDynamicOptions({
      templateRef: 'template:default/coordinate-demo',
      fieldName: 'metadata.space',
    }),
  ).rejects.toThrow(/Unsupported DynamicSelect tree structure/);
});
