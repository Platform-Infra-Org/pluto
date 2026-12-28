/**
 * Backstage's catalog pickers, mirrored from plugin-scaffolder's field
 * components: same filters, read as the user, and the same saved value. Every
 * one of them saves `stringifyEntityRef`, the full ref: `defaultKind` and
 * `defaultNamespace` only complete what a person types.
 */
import {
  makeValidator,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  type ChoiceResult,
  type FieldContext,
  type FieldHandler,
  MAX_CHOICES,
} from './handlers';
import { reason } from './reasons';
import { standardHandler } from './standard';
import type { Choice, FieldKind, FieldSpec } from './types';

type Json = Record<string, any>;

const KINDS: Record<string, FieldKind> = {
  MyGroupsPicker: 'entity',
  OwnerPicker: 'entity',
  EntityPicker: 'entity',
  OwnedEntityPicker: 'entity',
  MultiEntityPicker: 'entities',
  EntityTagsPicker: 'tags',
};
const FIELDS =
  'kind,metadata.name,metadata.namespace,metadata.title,spec.profile.displayName';
const PAGE = 500;
// ponytail: 10 000 entities; past that the list is reported as truncated.
const MAX_PAGES = 20;

const asArray = <T>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);

/** One OR branch in the catalog API's `a=1,a=2,b=3` form. */
const filterParam = (filter: Json) =>
  Object.entries(filter)
    .flatMap(([key, value]) =>
      asArray(value).map(v => {
        if (v?.exists) return key;
        return `${key}=${v}`;
      }),
    )
    .join(',');

/** The picker's catalog filters; `null` when nothing may be offered. */
function filtersFor(spec: FieldSpec, ctx: FieldContext): Json[] | null {
  const { catalogFilter, allowedKinds } = spec.uiOptions as Json;
  const own = catalogFilter ? asArray<Json>(catalogFilter) : undefined;
  switch (spec.uiField) {
    case 'MyGroupsPicker':
      return ctx.userEntityRef
        ? [{ kind: 'group', 'relations.hasMember': ctx.userEntityRef }]
        : null;
    case 'OwnerPicker':
      return own ?? [{ kind: allowedKinds || ['Group', 'User'] }];
    case 'OwnedEntityPicker':
      // An empty ownership list would drop the restriction, not apply it.
      return ctx.ownershipRefs.length
        ? (own ?? [{}]).map(f => ({
            ...f,
            ...(allowedKinds ? { kind: allowedKinds } : {}),
            'relations.ownedBy': ctx.ownershipRefs,
          }))
        : null;
    case 'MultiEntityPicker':
      return own ?? [{}];
    default:
      return own ?? [allowedKinds ? { kind: allowedKinds } : {}];
  }
}

/** A catalog read, shared through the per-user cache under its full URL. */
const read = (
  ctx: FieldContext,
  path: string,
  params: Record<string, string>,
) =>
  ctx.options.get(
    ctx.userEntityRef,
    `${path}?${new URLSearchParams(params)}`,
    () => ctx.client.json(path, params),
  ) as Promise<Json>;

async function entities(spec: FieldSpec, ctx: FieldContext) {
  const found = new Map<string, Choice>();
  let truncated = false;
  // One request per OR branch: the transport sends a parameter only once.
  for (const filter of filtersFor(spec, ctx) ?? []) {
    const param = filterParam(filter);
    let cursor: string | undefined;
    for (let page = 0; page === 0 || cursor; page++) {
      if (page === MAX_PAGES) {
        truncated = true;
        break;
      }
      const body = await read(ctx, '/api/catalog/entities/by-query', {
        fields: FIELDS,
        limit: String(PAGE),
        ...(cursor ? { cursor } : {}),
        ...(!cursor && param ? { filter: param } : {}),
      });
      for (const entity of body.items as Json[]) {
        const value = stringifyEntityRef(entity as any);
        found.set(value, {
          value,
          label:
            entity.spec?.profile?.displayName ??
            entity.metadata.title ??
            entity.metadata.name,
        });
      }
      cursor = body.pageInfo?.nextCursor;
    }
  }
  return { choices: [...found.values()], truncated };
}

async function tags(spec: FieldSpec, ctx: FieldContext) {
  const { kinds } = spec.uiOptions as Json;
  const body = await read(ctx, '/api/catalog/entity-facets', {
    facet: 'metadata.tags',
    ...(kinds ? { filter: filterParam({ kind: kinds }) } : {}),
  });
  return {
    choices: (body.facets['metadata.tags'] as { value: string }[])
      .map(({ value }) => ({ value, label: value }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    truncated: false,
  };
}

/** Every choice; `choices` bounds the list. */
async function load(spec: FieldSpec, ctx: FieldContext): Promise<ChoiceResult> {
  try {
    const list = spec.uiField === 'EntityTagsPicker' ? tags : entities;
    return { status: 'ok', ...(await list(spec, ctx)) };
  } catch {
    return {
      status: 'unavailable',
      reason: reason(ctx.language, 'unavailable'),
    };
  }
}

/** A typed ref as the picker would save it; undefined if it doesn't parse. */
function fullRef(spec: FieldSpec, value: string) {
  const { defaultKind, defaultNamespace } = spec.uiOptions as Json;
  try {
    return stringifyEntityRef(
      parseEntityRef(value, {
        defaultKind: spec.uiField === 'OwnerPicker' ? 'Group' : defaultKind,
        defaultNamespace: defaultNamespace || undefined,
      }),
    );
  } catch {
    return undefined;
  }
}

export const catalogPickersHandler: FieldHandler = {
  id: 'catalog-pickers',
  matches: spec => Object.hasOwn(KINDS, spec.uiField ?? ''),
  kind: spec => KINDS[spec.uiField!],

  async choices(spec, ctx, search) {
    const result = await load(spec, ctx);
    if (result.status !== 'ok') return result;
    const q = search?.trim().toLocaleLowerCase() ?? '';
    const matched = result.choices.filter(c =>
      c.label.toLocaleLowerCase().includes(q),
    );
    return {
      status: 'ok',
      choices: matched.slice(0, MAX_CHOICES),
      truncated: result.truncated || matched.length > MAX_CHOICES,
    };
  },

  async validate(spec, value, ctx) {
    const broken = await standardHandler.validate(spec, value, ctx);
    if (broken) return broken;
    const picked = asArray(value);

    // New tags are allowed; only their format counts.
    if (spec.uiField === 'EntityTagsPicker') {
      const { isValidTag } = makeValidator();
      return picked.every(v => isValidTag(v))
        ? undefined
        : reason(ctx.language, 'tag');
    }

    const result = await load(spec, ctx);
    if (result.status === 'unavailable') return result.reason;
    const live = new Set(
      result.status === 'ok' ? result.choices.map(c => c.value) : [],
    );
    if (spec.uiField === 'MyGroupsPicker' && !live.size)
      return reason(ctx.language, 'noGroups');
    // The real pickers default this to true; the chat only takes it spelled out.
    const arbitrary =
      spec.uiField !== 'MyGroupsPicker' &&
      spec.uiOptions.allowArbitraryValues === true;
    for (const v of picked) {
      if (live.has(v)) continue;
      const full = typeof v === 'string' ? fullRef(spec, v) : undefined;
      if (!full) return reason(ctx.language, 'invalid');
      if (full !== v && (arbitrary || live.has(full)))
        return reason(ctx.language, 'fullRef', full);
      if (!arbitrary) return reason(ctx.language, 'enum');
    }
    return undefined;
  },
};
