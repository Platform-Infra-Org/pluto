import { BackstageClient } from './backstageClient';
import { createTemplatePolicy } from './templatePolicy';
import { fakeTransport, status } from './testTransport';

const entity = (name: string, namespace = 'default') => ({
  kind: 'Template',
  metadata: { name, namespace, title: name },
  spec: { type: 'service' },
});

test('catalog mode discovers additions without restart and honors caller visibility on each page', async () => {
  const a = [entity('demo-resource'), entity('coordinate-demo')];
  const b = [entity('team-b', 'other')];
  // The caller whose authorization the transport carries; each caller sees its own Catalog.
  let caller = 'A';
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      expect(url.pathname).toBe('/api/catalog/entities/by-query');
      const rows = caller === 'A' ? a : b;
      if (url.searchParams.has('cursor'))
        return { items: rows.slice(1), pageInfo: {} };
      expect(url.searchParams.get('filter')).toBe('kind=template');
      return {
        items: rows.slice(0, 1),
        pageInfo: rows.length > 1 ? { nextCursor: 'second' } : {},
      };
    }),
  });
  const policy = createTemplatePolicy();
  expect((await policy.discover(client, {})).matched).toBe(2);
  a.push(entity('new-template', 'team-a'));
  const result = await policy.discover(client, {});
  expect(result.matched).toBe(3);
  expect(result.scope).toBe('catalog_visible');
  expect(
    result.templates.some(t => t.ref === 'template:team-a/new-template'),
  ).toBe(true);
  caller = 'B';
  expect(
    (await policy.discover(client, {})).templates.map(t => t.ref),
  ).toStrictEqual(['template:other/team-b']);
  caller = 'A';
  const page = await policy.discover(client, { maxResults: 1, offset: 1 });
  expect(page.nextOffset).toBe(2);
  expect(page.truncated).toBe(true);
  expect(page.matched).toBe(3);
  expect(
    (await policy.discover(client, { query: 'new-template' })).matched,
  ).toBe(1);
});

test('catalog mode accepts new valid refs but rejects malformed refs and schema reads denied by Catalog', async () => {
  const policy = createTemplatePolicy();
  expect(policy.assert('template:team-a/new-template')).toBe(
    'template:team-a/new-template',
  );
  expect(() => policy.assert('template:../new-template')).toThrow(/Invalid/);
  const seen: string[] = [];
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      seen.push(url.pathname);
      return status(403);
    }),
  });
  await expect(
    client.getTemplateSchema('template:team-a/new-template'),
  ).rejects.toThrow(/403/);
  expect(seen).toStrictEqual([
    '/api/catalog/entities/by-name/template/team-a/new-template',
  ]);
  await expect(policy.discover(client, {})).rejects.toThrow(/403/);
});
