/**
 * DynamicSelect fields: live choices from the endpoint the template declares,
 * read as the user and walked or listed the way the form does it.
 */
import {
  pickPath,
  toChoiceOptions,
  walkTree,
} from '@internal/plugin-platform-common';
import { PLUGINS } from '../tools/transport';
import {
  type ChoiceResult,
  type FieldContext,
  type FieldHandler,
  MAX_CHOICES,
} from './handlers';
import { reason } from './reasons';
import { standardHandler } from './standard';
import type { FieldSpec } from './types';

const LOAD_TIMEOUT_MS = 10_000;

const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** The `/api/...` path the form would read. Throws if there is none we allow. */
export function sourceUrl(spec: FieldSpec, allowlist?: string[]): string {
  const { proxyPath, pluginPath, url: direct } = spec.uiOptions;
  let url = text(direct);
  if (text(proxyPath)) url = `/api/proxy${proxyPath}`;
  else if (text(pluginPath))
    url = `/api/${(pluginPath as string).replace(/^\//, '')}`;
  if (!url)
    throw new Error('DynamicSelect declares no url, proxyPath or pluginPath');

  const path = url.split('?')[0];
  // No `%`, so nothing can hide an encoded `..` or `/`.
  const match = /^\/api\/([a-z][a-z0-9-]*)(\/[A-Za-z0-9_.~-]*)+$/.exec(path);
  if (
    !match ||
    !PLUGINS.has(match[1]) ||
    path.includes('//') ||
    url.includes('..') ||
    url.includes('#')
  )
    throw new Error('DynamicSelect source is not a safe Backstage API path');

  // Applies however the proxy is reached.
  if (allowlist && match[1] === 'proxy') {
    const proxied = path.slice('/api/proxy'.length);
    if (!allowlist.some(prefix => proxied.startsWith(prefix)))
      throw new Error(
        `Proxy path ${proxied} is not in aiChat.tools.proxyAllowlist`,
      );
  }
  return url;
}

/** A read that never settled would pin the cache's shared request. */
async function withTimeout<T>(read: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Timed out')),
          LOAD_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** A list or map of scalars; anything else would become junk choices. */
const isFlat = (data: unknown) =>
  !!data &&
  typeof data === 'object' &&
  Object.values(data).every(v =>
    ['string', 'number', 'boolean'].includes(typeof v),
  );

/** Every choice for the current parent values; `choices` bounds the list. */
export async function allChoices(
  spec: FieldSpec,
  ctx: FieldContext,
): Promise<ChoiceResult> {
  const parents = spec.dependsOn.map(dep => String(ctx.values[dep] ?? ''));
  const unset = spec.dependsOn.filter((_, i) => !parents[i]);
  if (unset.length) return { status: 'waiting', waitingFor: unset };

  const unavailable: ChoiceResult = {
    status: 'unavailable',
    reason: reason(ctx.language, 'unavailable'),
  };
  let data: unknown;
  try {
    const url = sourceUrl(spec, ctx.client.allowedProxyPrefixes);
    const load = () => {
      const [path, query] = url.split('?');
      return withTimeout(
        ctx.client.json(
          path,
          query ? Object.fromEntries(new URLSearchParams(query)) : undefined,
        ),
      );
    };
    // No user, nothing safe to key an entry by.
    data = ctx.userEntityRef
      ? await ctx.options.get(ctx.userEntityRef, url, load)
      : await load();
  } catch {
    return unavailable;
  }

  const treePath = text(spec.uiOptions.treePath);
  if (!treePath)
    return isFlat(data)
      ? { status: 'ok', choices: toChoiceOptions(data), truncated: false }
      : unavailable;

  const tree = pickPath(data, treePath);
  if (!walkTree(tree, [])) return unavailable;
  const level = walkTree(tree, parents);
  // A parent names a branch the tree no longer has.
  if (!level) return { status: 'waiting', waitingFor: spec.dependsOn };
  return {
    status: 'ok',
    choices: level.map(v => ({ value: v, label: v })),
    truncated: false,
  };
}

const isMulti = (spec: FieldSpec) =>
  spec.declarations.some(d => d.type === 'array');

export const dynamicSelectHandler: FieldHandler = {
  id: 'dynamic-select',
  matches: spec => spec.uiField === 'DynamicSelect',
  kind: spec => (isMulti(spec) ? 'multi-choice' : 'choice'),

  async choices(spec, ctx, search) {
    const result = await allChoices(spec, ctx);
    if (result.status !== 'ok') return result;
    const q = search?.trim().toLocaleLowerCase() ?? '';
    const matched = result.choices.filter(c =>
      c.label.toLocaleLowerCase().includes(q),
    );
    return {
      status: 'ok',
      choices: matched.slice(0, MAX_CHOICES),
      truncated: matched.length > MAX_CHOICES,
    };
  },

  async validate(spec, value, ctx) {
    const broken = await standardHandler.validate(spec, value, ctx);
    if (broken) return broken;
    const result = await allChoices(spec, ctx);
    if (result.status === 'waiting')
      return reason(ctx.language, 'waiting', result.waitingFor.join(', '));
    if (result.status === 'unavailable') return result.reason;
    const live = new Set(result.choices.map(c => c.value));
    const picked = Array.isArray(value) ? value : [value];
    return picked.every(v => live.has(v))
      ? undefined
      : reason(ctx.language, 'enum');
  },
};
