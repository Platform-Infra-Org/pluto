import { Request } from '@internal/plugin-platform-common';
import {
  selectResourceCreation,
  creationMatchesResource,
} from './resourceProvenance';

const create = (extra: Partial<Request> = {}): Request => ({
  id: 10,
  kind: 'CREATE',
  state: 'SUCCEEDED',
  resourceType: 'virtual-machine',
  resourceName: 'client-portal',
  requester: 'casey',
  params: {},
  approvals: [],
  policy: { mode: 'SINGLE' },
  createdAt: '2026-10-13T00:00:00Z',
  updatedAt: '2026-10-13T00:00:00Z',
  ...extra,
});
const select = (requests: Request[], id?: string) =>
  selectResourceCreation(
    requests,
    'client-portal',
    'virtual-machine',
    'default',
    id,
  );

it('links exact name/type to the successful CREATE requester', () => {
  expect(select([create()])).toEqual({
    sourceRequestId: 10,
    resourceRequester: 'casey',
  });
});
it.each([
  'client-portal',
  'resource:default/client-portal',
  '["resource:default/other","resource:default/client-portal"]',
])(
  'matches actual workflow output %s even when the input name differs',
  resultRef => {
    expect(select([create({ resourceName: 'batch', resultRef })])).toEqual({
      sourceRequestId: 10,
      resourceRequester: 'casey',
    });
  },
);
it('never guesses the requester of a Git-seeded entity without request history', () => {
  expect(select([])).toEqual({});
});
it('does not confuse failed, wrong-type, wrong-name or wrong-namespace requests', () => {
  for (const extra of [
    { state: 'FAILED' as const },
    { kind: 'DELETE' as const },
    { resourceType: 'postgres' },
    { resourceName: 'different' },
    { resultRef: 'resource:other/client-portal' },
    { resultRef: 'resource:default/different' },
    { resultRef: 'https://example.test/client-portal' },
  ])
    expect(
      creationMatchesResource(
        create(extra),
        'client-portal',
        'virtual-machine',
        'default',
      ),
    ).toBe(false);
});
it('leaves reused names unresolved when there are multiple possible CREATE requests', () => {
  expect(select([create(), create({ id: 11, requester: 'other' })])).toEqual(
    {},
  );
});
it('accepts a verified catalog create-request-id to disambiguate', () => {
  expect(
    select([create(), create({ id: 11, requester: 'other' })], '10'),
  ).toEqual({ sourceRequestId: 10, resourceRequester: 'casey' });
});
it.each(['0', '-1', 'bogus', '12'])(
  'rejects invalid or unrelated explicit request id %s',
  id => {
    expect(() => select([create()], id)).toThrow();
  },
);
