import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BackstageClient } from '../src/backstage-client.mjs';
import { schemaToFormPlan } from '../src/form-schema.mjs';

const tree = {
  coordinates: [
    { value: 'space-a', label: 'Space A', children: [
      { value: 'network-a', label: 'Network A', children: [
        { value: 'eu-west-1', label: 'Europe', children: [
          { value: 'island-a', label: 'Island A', children: [
            { value: 'dev', label: 'Development' }, { value: 'prod', label: 'Production' }
          ] }
        ] }
      ] },
      { value: 'network-b', label: 'Network B', children: [] }
    ] },
    { value: 'space-b', label: 'Space B', children: [] },
  ]
};

const coordinateSchema = {
  title: 'Coordinates (demo)',
  steps: [{ title: 'Where should it live?', schema: {
    required: ['metadata'],
    properties: {
      metadata: { type: 'object', title: 'Coordinates', required: [
        'space', 'network', 'region', 'island', 'environment'
      ], properties: Object.fromEntries(
        ['space', 'network', 'region', 'island', 'environment'].map((name, i, fields) =>
          [name, { type: 'string', title: name,
            'ui:field': 'DynamicSelect',
            'ui:options': { proxyPath: '/demo-options/coordinate-tree', treePath: 'coordinates',
              ...(i ? { dependsOn: fields.slice(0, i) } : {}) }
          }]
        )
      ) }
    }
  }}]
};

const demoSchema = {
  title: 'Demo Resource',
  steps: [{ title: 'Resource details', schema: {
    required: ['resourceName', 'region'],
    properties: {
      resourceName: { type: 'string' },
      region: { type: 'string', 'ui:field': 'DynamicSelect', 'ui:options': { proxyPath: '/demo-options/regions' } },
      valuesFile: { type: 'string', 'ui:field': 'PlatformFile', 'ui:options': { accept: '.yaml,.yml,.json' } },
    }
  }}]
};

const postgresSchema = {
  title: 'Postgres',
  steps: [{ title: 'Credentials', schema: {
    properties: { apiKey: { type: 'string', default: 'must-not-leak', 'ui:field': 'PlatformSecret' } }
  }}]
};

let endpointCalls = [];
function makeClient() {
  endpointCalls = [];
  return new BackstageClient({ tokenProvider: () => 'user-token-for-tests',
    baseUrl: 'http://localhost:7007',
    allowedProxyPrefixes: ['/demo-options/'],
    fetchFn: async (url, init) => {
      endpointCalls.push({ path: url.pathname, token: init.headers.Authorization });
      if (url.pathname.includes('/entities/by-name/template/')) return new Response(JSON.stringify({kind:'Template'}), {status: 200});
      if (url.pathname.endsWith('/parameter-schema')) {
        const data = url.pathname.includes('coordinate-demo') ? coordinateSchema
          : url.pathname.includes('postgres') ? postgresSchema : demoSchema;
        return new Response(JSON.stringify(data), { status: 200 });
      }
      if (url.pathname === '/api/proxy/demo-options/coordinate-tree') return new Response(JSON.stringify(tree), { status: 200 });
      if (url.pathname === '/api/proxy/demo-options/regions') return new Response(JSON.stringify([
        { value: 'eu-west-1', label: 'Ireland' }
      ]), { status: 200 });
      return new Response('not found', { status: 404 });
    }
  });
}

test('form plan exposes nested required fields and valid sibling dependencies', async () => {
  const client = makeClient();
  const r = await client.describeTemplateForm('template:default/coordinate-demo');
  assert.equal(r.title, 'Coordinates (demo)');
  const env = r.fields.find(x => x.path === 'metadata.environment');
  assert.equal(env.required, true);
  assert.deepEqual(env.dependsOn, ['metadata.space', 'metadata.network', 'metadata.region', 'metadata.island']);
  assert.equal(env.dynamic.treePath, 'coordinates');
  assert.equal(r.fields.length, 6);
});

test('form plan returns required, optional and special PlatformFile fields', () => {
  const r = schemaToFormPlan({ templateRef: 'template:default/demo-resource', ...demoSchema });
  assert.equal(r.fields.find(x => x.path === 'resourceName').required, true);
  assert.equal(r.fields.find(x => x.path === 'valuesFile').required, false);
  assert.equal(r.fields.find(x => x.path === 'valuesFile').requiresAdapter, true);
});

test('form plan must not include secret default values', () => {
  const r = schemaToFormPlan({ templateRef: 'template:default/provision-postgres', ...postgresSchema });
  const field = r.fields.find(x => x.path === 'apiKey');
  assert.equal(field.sensitive, true);
  assert.equal('default' in field, false);
});

test('old flat DynamicSelect continues working', async () => {
  const client = makeClient();
  const r = await client.resolveDynamicOptions({ templateRef: 'template:default/demo-resource', fieldName: 'region' });
  assert.equal(r.options[0].value, 'eu-west-1');
});

test('nested DynamicSelect lists root choices and stops when parents missing', async () => {
  const client = makeClient();
  const ref = 'template:default/coordinate-demo';
  const root = await client.resolveDynamicOptions({ templateRef: ref, fieldName: 'metadata.space' });
  assert.deepEqual(root.options.map(x => x.value), ['space-a', 'space-b']);
  const waiting = await client.resolveDynamicOptions({ templateRef: ref, fieldName: 'metadata.network' });
  assert.equal(waiting.needsInput, true);
  assert.deepEqual(waiting.missingDependencies, ['metadata.space']);
  assert.equal(endpointCalls.filter(x => x.path === '/api/proxy/demo-options/coordinate-tree').length, 1);
});

test('nested DynamicSelect selects right descendants, no cross-branch leak', async () => {
  const client = makeClient();
  const ref = 'template:default/coordinate-demo';
  const network = await client.resolveDynamicOptions({
    templateRef: ref, fieldName: 'metadata.network', selectedValues: { 'metadata.space': 'space-a' }
  });
  assert.deepEqual(network.options.map(x => x.value), ['network-a', 'network-b']);
  const region = await client.resolveDynamicOptions({
    templateRef: ref, fieldName: 'metadata.region', selectedValues: {
      'metadata.space': 'space-a', 'metadata.network': 'network-a'
    }
  });
  assert.deepEqual(region.options.map(x => x.value), ['eu-west-1']);
  await assert.rejects(
    client.resolveDynamicOptions({ templateRef: ref, fieldName: 'metadata.region', selectedValues: {
      'metadata.space': 'space-b', 'metadata.network': 'network-a'
    }}), /not valid for the current parent/
  );
});

test('nested paths cannot bypass schema allowlist or select special fields', async () => {
  const client = makeClient();
  await assert.rejects(() => client.resolveDynamicOptions({
    templateRef: 'template:default/coordinate-demo', fieldName: 'metadata.nope'
  }), /not declared/);
  await assert.rejects(() => client.resolveDynamicOptions({
    templateRef: 'template:default/coordinate-demo', fieldName: 'metadata..space'
  }), /Invalid field path/);
  const blocked = new BackstageClient({ tokenProvider: () => 'user-token-for-tests',
    baseUrl: 'http://localhost:7007', allowedProxyPrefixes: ['/other/'],
    fetchFn: async url => new Response(JSON.stringify(url.pathname.includes('/by-name/')?{kind:'Template'}:coordinateSchema), {status: 200})
  });
  await assert.rejects(() => blocked.resolveDynamicOptions({
    templateRef: 'template:default/coordinate-demo', fieldName: 'metadata.space'
  }), /not allowlisted/);
});

test('unsupported backend tree shapes fail closed with adapter explanation', async () => {
  const client = new BackstageClient({ tokenProvider: () => 'user-token-for-tests',
    baseUrl: 'http://localhost:7007', allowedProxyPrefixes: ['/demo-options/'],
    fetchFn: async url => new Response(JSON.stringify(url.pathname.includes('/parameter-schema')
      ? coordinateSchema : url.pathname.includes('/by-name/')?{kind:'Template'} : { coordinates: true }), {status: 200})
  });
  await assert.rejects(() => client.resolveDynamicOptions({
    templateRef: 'template:default/coordinate-demo', fieldName: 'metadata.space'
  }), /Unsupported DynamicSelect tree structure/);
});
