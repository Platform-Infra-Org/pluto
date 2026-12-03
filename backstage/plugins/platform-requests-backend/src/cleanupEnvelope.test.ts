import { parseCleanupEnvelope } from './cleanupEnvelope';

const encode = (payload: unknown) =>
  JSON.stringify({ $: 'create-postgres-abc', 'request-json': payload });
it('extracts independent roots while preserving every nested DELETE payload field', () => {
  const vm = {
    children: {
      a_record: { children: 'NONE', resource_id: 'nested-a' },
      cname: { children: 'NONE', resource_id: 'nested-cname' },
      resource_id: 'vm1',
    },
    awx: { configured: false },
  };
  const dns = {
    children: 'NONE',
    resource_id: 'standalone-a',
    zone: 'example.test',
  };
  const parsed = parseCleanupEnvelope(
    encode({ 'linux-vm': vm, a_record: dns }),
  )!;
  expect(parsed.originWorkflow).toBe('create-postgres-abc');
  expect(parsed.roots.map(root => root.name)).toEqual(['vm1', 'standalone-a']);
  expect(parsed.roots.map(root => root.requestJson)).toEqual([vm, dns]);
});
it('supports repeated resource types and partial roots without resource IDs', () => {
  const parsed = parseCleanupEnvelope(
    encode({
      'linux-vm': [{ resource_id: 'vm1' }, { name: 'vm2', configured: false }],
      a_record: { name: 'third.example.test' },
    }),
  )!;
  expect(parsed.roots).toHaveLength(3);
  expect(parsed.roots[1]).toMatchObject({
    name: 'linux-vm-2',
    type: 'linux-vm',
    requestJson: { name: 'vm2', configured: false },
  });
});
it('accepts a direct DELETE payload whose type can come from the origin', () => {
  expect(
    parseCleanupEnvelope(encode({ name: 'partial-vm', configured: false }))
      ?.roots,
  ).toHaveLength(1);
});
it.each([
  { 'request-json': {} },
  { $: '', 'request-json': { resource_id: 'x' } },
  { $: 'valid', 'request-json': '{}' },
  { $: 'valid', 'request-json': {} },
  { $: 'valid', 'request-json': { vm: [] } },
  { $: 'valid', 'request-json': { vm: { resource_id: 42 } } },
  {
    $: 'valid',
    'request-json': { vm: [{ resource_id: 'x' }, { resource_id: 'x' }] },
  },
  {
    $: 'valid',
    'request-json': {
      vm: { resource_id: 'x', children: { resource_id: 'y' } },
    },
  },
  { $: 'valid', 'request-json': { resource_id: 'x' }, unexpected: true },
])('rejects malformed or ambiguous contract %j', value =>
  expect(() => parseCleanupEnvelope(JSON.stringify(value))).toThrow(),
);
it('leaves legacy entries explicit and hashes semantic JSON rather than key order', () => {
  expect(
    parseCleanupEnvelope('{"state-json":{"resource_id":"legacy"}}'),
  ).toBeUndefined();
  expect(
    parseCleanupEnvelope(encode({ resource_id: 'x', a: 1 }))?.payloadHash,
  ).toBe(parseCleanupEnvelope(encode({ a: 1, resource_id: 'x' }))?.payloadHash);
  expect(
    parseCleanupEnvelope(encode({ resource_id: 'x', a: 2 }))?.payloadHash,
  ).not.toBe(
    parseCleanupEnvelope(encode({ resource_id: 'x', a: 1 }))?.payloadHash,
  );
});

it('normalizes owner/requester aliases without changing DELETE payloads', () => {
  const payload = { vm: { resource_id: 'vm1' } };
  const parse = (metadata: object) =>
    parseCleanupEnvelope(
      JSON.stringify({ $: 'create-vm', ...metadata, 'request-json': payload }),
    )!;
  const owner = parse({ owner: 'Payments' });
  const requester = parse({ requester: 'group:default/payments' });
  expect(owner.requestGroup).toBe('group:default/payments');
  expect(owner.payloadHash).toBe(requester.payloadHash);
  expect(owner.requestJson).toEqual(payload);
  expect(owner.legacyPayloadHash).not.toBe(owner.payloadHash);
  expect(() => parse({ owner: 'payments', requester: 'checkout' })).toThrow(
    'different groups',
  );
  expect(() => parse({ owner: 'user:default/pat' })).toThrow('catalog Group');
});
