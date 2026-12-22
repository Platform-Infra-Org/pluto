import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BackstageClient } from '../src/backstage-client.mjs';

const sampleSchema = {
  title: 'Demo Resource',
  steps: [{ title: 'Resource details', schema: {
    required: ['resourceName', 'region'],
    properties: {
      resourceName: { type: 'string', title: 'Name' },
      region: { type: 'string', 'ui:field': 'DynamicSelect', 'ui:options': { proxyPath: '/demo-options/regions' } },
      valuesFile: { type: 'string', 'ui:field': 'PlatformFile' }
    }
  }}]
};
const calls = [];
const fakeFetch = async url => {
  calls.push(url.pathname + url.search);
  if (url.pathname.endsWith('/entities/by-query')) {
    const cursor = url.searchParams.get('cursor');
    return new Response(JSON.stringify(cursor ? {
      items: [{ kind: 'Template', metadata: { name: 'future-template', title: 'Future Template' }, spec: { type: 'service' } }], pageInfo: {}
    } : {
      items: [{ kind: 'Template', metadata: { name: 'demo-resource', title: 'Demo Resource', description: 'Provision a demo resource', tags: ['demo'], namespace: 'default' }, spec: { owner: 'payments', type: 'demo' } }],
      pageInfo: { nextCursor: 'page-two' }
    }), { status: 200 });
  }
  if (url.pathname.includes('/entities/by-name/template/')) return new Response(JSON.stringify({kind:'Template',metadata:{name:'demo-resource'}}),{status:200});
  if (url.pathname.endsWith('/parameter-schema')) return new Response(JSON.stringify(sampleSchema), { status: 200 });
  if (url.pathname === '/api/proxy/demo-options/regions') {
    return new Response(JSON.stringify([{ value: 'eu-west-1', label: 'Ireland' }]), { status: 200 });
  }
  return new Response('Not found', { status: 404 });
};
const client = new BackstageClient({ tokenProvider: () => 'user-token-for-tests', baseUrl: 'http://localhost:3002', fetchFn: fakeFetch, allowedProxyPrefixes: ['/demo-options/'] });

test('Catalog pagination includes newly added templates without changing code', async () => {
  const r = await client.listTemplates();
  assert.equal(r.templates.length, 2);
  assert.equal(r.templates[1].ref, 'template:default/future-template');
});

test('Keyword search returns matching templates', async () => {
  const r = await client.listTemplates({ query: 'demo' });
  assert.deepEqual(r.templates.map(x => x.ref), ['template:default/demo-resource']);
});

test('Live schema reveals required fields and custom ui extensions', async () => {
  const r = await client.getTemplateSchema('template:default/demo-resource');
  assert.deepEqual(r.steps[0].schema.required, ['resourceName', 'region']);
  assert.equal(r.steps[0].schema.properties.valuesFile['ui:field'], 'PlatformFile');
});

test('DynamicSelect resolves schema-defined proxy endpoint', async () => {
  const r = await client.resolveDynamicOptions({ templateRef: 'template:default/demo-resource', fieldName: 'region' });
  assert.equal(r.options[0].value, 'eu-west-1');
  assert.ok(calls.some(x => x.startsWith('/api/proxy/demo-options/regions')));
});

test('Unsafe/unknown template refs and non-dynamic fields cannot initiate calls', async () => {
  await assert.rejects(() => client.getTemplateSchema('template:../../secrets'), /Use template/);
  await assert.rejects(() => client.resolveDynamicOptions({ templateRef: 'template:default/demo-resource', fieldName: 'valuesFile' }), /not DynamicSelect/);
});

test('Allowlist blocks unapproved proxy paths', async () => {
  const blocked = new BackstageClient({ tokenProvider: () => 'user-token-for-tests', baseUrl: 'http://localhost:3002', fetchFn: fakeFetch, allowedProxyPrefixes: ['/only-approved/'] });
  await assert.rejects(() => blocked.resolveDynamicOptions({ templateRef: 'template:default/demo-resource', fieldName: 'region' }), /not allowlisted/);
});
