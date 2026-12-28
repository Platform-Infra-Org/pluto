import { BackstageClient } from './backstageClient';
import { fakeTransport } from './testTransport';

/** A catalog of `count` templates, served 100 per page like the real one. */
function catalog(count: number) {
  const all = Array.from({ length: count }, (_, i) => ({
    kind: 'Template',
    metadata: {
      name: `service-${i}`,
      namespace: 'default',
      title: `Service ${i}`,
      tags: ['create', 'service'],
    },
    spec: { type: 'service' },
  }));
  all.push(
    {
      kind: 'Template',
      metadata: {
        name: 'linux',
        namespace: 'default',
        title: 'Linux machine (demo)',
        tags: ['create', 'vm', 'linux'],
      },
      spec: { type: 'resource' },
    },
    {
      kind: 'Template',
      metadata: {
        name: 'windows',
        namespace: 'default',
        title: 'Windows machine (demo)',
        tags: ['create', 'vm', 'windows'],
      },
      spec: { type: 'resource' },
    },
  );
  const pages: number[] = [];
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      const start = Number(url.searchParams.get('cursor') ?? 0);
      pages.push(start);
      const end = start + 100;
      return {
        items: all.slice(start, end),
        pageInfo: end < all.length ? { nextCursor: String(end) } : {},
      };
    }),
  });
  return { client, pages };
}

it('finds templates past the first catalog page, by any word, best first', async () => {
  const { client, pages } = catalog(150);
  const result = await client.listTemplates({ query: 'linux vm' });
  expect(pages).toEqual([0, 100]);
  expect(result.templates.map(t => t.ref)).toEqual([
    'template:default/linux',
    'template:default/windows',
  ]);
});

it('pages through a large catalog without losing any template', async () => {
  const { client } = catalog(150);
  const seen: string[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page: Awaited<ReturnType<typeof client.listTemplates>> =
      await client.listTemplates({ maxResults: 50, offset });
    seen.push(...page.templates.map(t => t.ref));
    offset = page.nextOffset;
  }
  expect(seen).toHaveLength(152);
  expect(new Set(seen).size).toBe(152);
});
