/** Shared by the field handler tests: a client whose requests are recorded. */
import { BackstageClient } from '../tools/backstageClient';
import { fakeTransport } from '../tools/testTransport';
import type { FieldContext } from './handlers';
import type { FieldSpec } from './types';

export function spec(
  uiField: string,
  uiOptions: Record<string, unknown> = {},
  raw: Record<string, unknown> = { type: 'string' },
): FieldSpec {
  return {
    path: 'f',
    page: 0,
    pageTitle: 'P',
    title: 'F',
    declarations: [{ ...raw, 'ui:field': uiField }],
    uiField,
    uiOptions,
    required: true,
    dependsOn: [],
    active: true,
  };
}

export function context(
  respond: (url: URL) => unknown = () => ({ items: [] }),
  over: Partial<FieldContext> = {},
) {
  const calls: URL[] = [];
  const ctx: FieldContext = {
    userEntityRef: 'user:ops/dana',
    ownershipRefs: ['user:ops/dana', 'group:ops/infra'],
    values: {},
    language: 'en',
    options: { get: (_user, _url, load) => load() },
    client: new BackstageClient({
      transport: fakeTransport(url => {
        calls.push(url);
        return respond(url);
      }),
    }),
    ...over,
  };
  return { ctx, calls };
}
