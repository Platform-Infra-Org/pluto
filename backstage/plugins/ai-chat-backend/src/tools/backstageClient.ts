import { allChoices, sourceUrl } from '../fields/dynamicSelect';
import { assertPath, describeTemplate } from '../fields/form';
import type { OptionCache } from '../fields/optionCache';
import type { DraftValues } from '../fields/types';
import { schemaToFormPlan } from './formSchema';
import { schemaRevision } from './schemaRevision';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/**
 * Fetches a Backstage API path and returns its parsed JSON body. The transport
 * owns the base URL, the caller's credentials, timeouts and size limits.
 */
export type Transport = (
  path: string,
  searchParams?: Record<string, unknown>,
) => Promise<unknown>;

/** What the read-only tool functions need from a client. */
export type JsonClient = {
  json(path: string, searchParams?: Record<string, unknown>): Promise<Json>;
};

/**
 * Read-only Backstage API client. Every call goes through the injected
 * transport, which carries the authenticated user's authorization.
 * Never accepts a URL or remote host as a model-supplied argument.
 */

function parseTemplateRef(input: string) {
  // A strict allowlist avoids path traversal and template-ref ambiguity.
  const match =
    /^template:([a-z0-9][a-z0-9._-]*)\/([a-z0-9][a-z0-9._-]*)$/i.exec(input);
  if (!match || match[1].includes('..') || match[2].includes('..')) {
    throw new Error(
      'Use template:<namespace>/<name>, e.g. template:default/demo-resource',
    );
  }
  return { namespace: match[1].toLowerCase(), name: match[2].toLowerCase() };
}

function compactTemplate(entity: Json) {
  const metadata = entity.metadata ?? {};
  const spec = entity.spec ?? {};
  return {
    ref: `template:${(
      metadata.namespace || 'default'
    ).toLowerCase()}/${metadata.name.toLowerCase()}`,
    name: metadata.name,
    title: metadata.title || metadata.name,
    description: metadata.description || '',
    tags: metadata.tags || [],
    type: spec.type || '',
    owner: spec.owner || '',
    resourceType: metadata.annotations?.['platform.io/resource-type'] || null,
  };
}

/** `{a: {b: 1}}` and `{'a.b': 1}` both become `{'a.b': 1}`. */
function dotted(values: Json, prefix = '', depth = 0): [string, Json][] {
  return Object.entries(values).flatMap(([key, value]): [string, Json][] =>
    value && typeof value === 'object' && !Array.isArray(value) && depth < 8
      ? dotted(value, `${prefix}${key}.`, depth + 1)
      : [[prefix + key, value]],
  );
}

export class BackstageClient implements JsonClient {
  private readonly transport: Transport;
  private readonly optionCache: OptionCache;
  /** Unset: any proxy path a visible template declares. */
  readonly allowedProxyPrefixes?: string[];

  constructor({
    transport,
    allowedProxyPrefixes,
    optionCache,
  }: {
    transport: Transport;
    allowedProxyPrefixes?: string[];
    optionCache?: OptionCache;
  }) {
    this.transport = transport;
    this.optionCache = optionCache ?? { get: (_user, _url, load) => load() };
    this.allowedProxyPrefixes = allowedProxyPrefixes?.filter(
      p => /^\/[a-zA-Z0-9/_-]+\/$/.test(p) && !p.includes('..'),
    );
  }

  async json(
    path: string,
    searchParams?: Record<string, unknown>,
  ): Promise<Json> {
    if (!path.startsWith('/api/'))
      throw new Error('Only Backstage API paths are allowed');
    return this.transport(path, searchParams);
  }

  async listTemplates({
    query = '',
    maxResults = 50,
    offset = 0,
  }: { query?: string; maxResults?: number; offset?: number } = {}) {
    const normalizedLimit = Math.min(
      Math.max(Number(maxResults) || 50, 1),
      100,
    );
    const start = Math.min(2000, Math.max(0, Math.trunc(Number(offset) || 0)));
    const templates: ReturnType<typeof compactTemplate>[] = [];
    const seen = new Set<string>();
    const seenCursors = new Set<string>();
    let cursor: string | undefined;
    let truncated = false;

    // We paginate server-side rather than assuming there will always be 12 templates.
    for (let pageNo = 0; pageNo < 20; pageNo++) {
      const params = cursor
        ? { cursor }
        : {
            filter: 'kind=template',
            limit: 100,
            fields:
              'kind,metadata.name,metadata.namespace,metadata.title,metadata.description,metadata.tags,metadata.annotations,spec.type,spec.owner',
          };
      const page = await this.json('/api/catalog/entities/by-query', params);
      if (!Array.isArray(page.items))
        throw new Error('Unexpected Catalog response shape');
      for (const entity of page.items) {
        if (
          entity?.kind?.toLowerCase() === 'template' &&
          typeof entity.metadata?.name === 'string'
        ) {
          const item = compactTemplate(entity);
          try {
            parseTemplateRef(item.ref);
          } catch {
            continue;
          }
          if (!seen.has(item.ref)) {
            templates.push(item);
            seen.add(item.ref);
          }
        }
      }
      const next = page.pageInfo?.nextCursor;
      if (!next) break;
      if (typeof next !== 'string' || seenCursors.has(next) || pageNo === 19) {
        truncated = true;
        break;
      }
      seenCursors.add(next);
      cursor = next;
    }
    const q = query.trim().toLocaleLowerCase();
    const scored = templates
      .map(item => {
        const title = item.title.toLocaleLowerCase();
        const name = item.name.toLocaleLowerCase();
        const other = `${item.description} ${item.tags.join(' ')} ${
          item.type
        } ${item.resourceType || ''}`.toLocaleLowerCase();
        const score = q
          ? (title.includes(q) ? 5 : 0) +
            (name.includes(q) ? 5 : 0) +
            (other.includes(q) ? 2 : 0)
          : 1;
        return { item, score };
      })
      .filter(x => x.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.item.title.localeCompare(b.item.title) ||
          a.item.ref.localeCompare(b.item.ref),
      );
    const end = start + normalizedLimit;
    return {
      templates: scored.slice(start, end).map(x => x.item),
      matched: scored.length,
      offset: start,
      nextOffset: end < scored.length ? end : null,
      truncated: truncated || end < scored.length,
      scanTruncated: truncated,
      scope: 'catalog_visible',
      note: 'Live Catalog results for the authenticated user. Visibility does not imply execute permission. If scanTruncated is true, matched is a lower bound. Keyword matching is not semantic.',
    };
  }

  /** Explicit allowlist discovery: look up only permitted template refs using THIS user's authorization.
   * Does not list all Catalog entries or allow blocked templates to leak via search.
   */
  async listApprovedTemplates(
    refs: string[],
    {
      query = '',
      maxResults = 30,
      offset = 0,
    }: { query?: string; maxResults?: number; offset?: number } = {},
  ) {
    if (!Array.isArray(refs) || refs.length > 100)
      throw new Error('Invalid allowed template list');
    const templates: ReturnType<typeof compactTemplate>[] = [];
    let index = 0;
    const workers = Array.from(
      { length: Math.min(4, refs.length) },
      async () => {
        while (index < refs.length) {
          const ref = refs[index++];
          const { namespace, name } = parseTemplateRef(ref);
          let entity: Json;
          try {
            entity = await this.json(
              `/api/catalog/entities/by-name/template/${namespace}/${name}`,
            );
          } catch (error) {
            if (/(?:returned (401|403)|HTTP 404)/.test((error as Json).message))
              continue;
            throw error;
          }
          if (entity?.kind?.toLowerCase() !== 'template') continue;
          const meta = entity.metadata ?? {};
          if (
            (meta.namespace || 'default').toLowerCase() !== namespace ||
            String(meta.name || '').toLowerCase() !== name
          )
            continue;
          templates.push(compactTemplate(entity));
        }
      },
    );
    await Promise.all(workers);
    const q = String(query).trim().toLowerCase();
    const result = templates
      .map(item => {
        const title = String(item.title).toLowerCase();
        const name = String(item.name).toLowerCase();
        const other = `${item.description} ${(item.tags || []).join(' ')} ${
          item.type
        } ${item.resourceType || ''}`.toLowerCase();
        const score = q
          ? (title.includes(q) ? 5 : 0) +
            (name.includes(q) ? 5 : 0) +
            (other.includes(q) ? 2 : 0)
          : 1;
        return { item, score };
      })
      .filter(x => x.score > 0)
      .sort(
        (a, b) => b.score - a.score || a.item.ref.localeCompare(b.item.ref),
      );
    const limit = Math.min(Math.max(Number(maxResults) || 30, 1), 100);
    const start = Math.min(2000, Math.max(0, Math.trunc(Number(offset) || 0)));
    const end = start + limit;
    return {
      templates: result.slice(start, end).map(x => x.item),
      matched: result.length,
      truncated: end < result.length,
      offset: start,
      nextOffset: end < result.length ? end : null,
      scanTruncated: false,
      scope: 'ai_approved_and_visible',
      note: 'Catalog results are limited to explicitly approved templates visible to this user.',
    };
  }

  async getTemplateSchema(templateRef: string) {
    const { namespace, name } = parseTemplateRef(templateRef);
    // Do not rely on Scaffolder returning a schema to imply Catalog visibility.
    // Query Catalog with this same user's authorization; a 401/403/404 aborts here.
    const entity = await this.json(
      `/api/catalog/entities/by-name/template/${namespace}/${name}`,
    );
    if (entity?.kind?.toLowerCase() !== 'template')
      throw new Error('Template not available to this user');
    const schema = await this.json(
      `/api/scaffolder/v2/templates/${namespace}/template/${name}/parameter-schema`,
    );
    if (!Array.isArray(schema.steps))
      throw new Error('Unexpected Scaffolder parameter schema response');
    return {
      templateRef: `template:${namespace}/${name}`,
      schemaRevision: schemaRevision(schema),
      ...schema,
    };
  }

  async describeTemplateForm(templateRef: string) {
    const schema = await this.getTemplateSchema(templateRef);
    return schemaToFormPlan(schema);
  }

  async resolveDynamicOptions({
    templateRef,
    fieldName,
    selectedValues = {},
  }: {
    templateRef: string;
    fieldName: string;
    selectedValues?: Json;
  }) {
    const schema = await this.getTemplateSchema(templateRef);
    assertPath(fieldName);
    if (
      !selectedValues ||
      Array.isArray(selectedValues) ||
      typeof selectedValues !== 'object'
    ) {
      throw new Error(
        'selectedValues must be an object of previously chosen field values',
      );
    }
    if (Object.keys(selectedValues).length > 40)
      throw new Error('Too many selected field values');
    const values: DraftValues = Object.fromEntries(dotted(selectedValues));
    const spec = describeTemplate(
      schema.templateRef,
      schema,
      values,
    ).fields.find(f => f.path === fieldName);
    if (!spec)
      throw new Error(`Field ${fieldName} is not declared in the template`);
    if (spec.uiField !== 'DynamicSelect')
      throw new Error(`Field ${fieldName} is not DynamicSelect`);
    for (const name of spec.dependsOn) {
      const value = values[name];
      if (
        value !== undefined &&
        (!['string', 'number'].includes(typeof value) ||
          String(value).length > 200)
      )
        throw new Error(`Invalid selected value for ${name}`);
    }
    // Throws the specific reason a source is refused; the handler only says
    // "unavailable".
    sourceUrl(spec, this.allowedProxyPrefixes);

    // Who the cache entry belongs to. Without a user there is nothing safe to
    // key it by, so read straight through.
    const user = await this.json('/api/auth/v1/userinfo').then(
      info => info?.userEntityRef as string | undefined,
      () => undefined,
    );
    const result = await allChoices(spec, {
      userEntityRef: user ?? '',
      ownershipRefs: [],
      values,
      language: 'en',
      client: this,
      options: user ? this.optionCache : { get: (_u, _url, load) => load() },
    });
    if (result.status === 'unavailable') throw new Error(result.reason);
    if (result.status === 'waiting')
      return {
        templateRef,
        fieldName,
        needsInput: true,
        missingDependencies: result.waitingFor,
        options: [],
        note: 'Collect parent values first, then call again.',
      };
    return {
      templateRef,
      fieldName,
      dependencies: spec.dependsOn,
      options: result.choices.slice(0, 1000),
      note: 'Live options for the current parent values; recheck before any submission.',
    };
  }
}
