import { getFieldAtPath, schemaToFormPlan } from './form-schema.mjs';
import { readDotPath, resolveHierarchicalOptions, normalizeFlatOptions } from './tree-options.mjs';
import {schemaRevision} from './schema-revision.mjs';

/**
 * Read-only Backstage API client. Current POC uses a local static test credential;
 * production needs verified per-user authorization via a Backstage gateway.
 * Never accepts a URL or remote host as a model-supplied argument.
 */

function safeBaseUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('BACKSTAGE_BASE_URL must be http(s)');
  if (url.username || url.password) throw new Error('Do not place credentials in BACKSTAGE_BASE_URL');
  if (url.pathname !== '/' || url.search || url.hash) throw new Error('BACKSTAGE_BASE_URL must be an origin only');
  return url;
}

function parseTemplateRef(input) {
  // A strict allowlist avoids path traversal and template-ref ambiguity.
  const match = /^template:([a-z0-9][a-z0-9._-]*)\/([a-z0-9][a-z0-9._-]*)$/i.exec(input);
  if (!match || match[1].includes('..') || match[2].includes('..')) {
    throw new Error('Use template:<namespace>/<name>, e.g. template:default/demo-resource');
  }
  return { namespace: match[1].toLowerCase(), name: match[2].toLowerCase() };
}

function compactTemplate(entity) {
  const metadata = entity.metadata ?? {};
  const spec = entity.spec ?? {};
  return {
    ref: `template:${(metadata.namespace || 'default').toLowerCase()}/${metadata.name.toLowerCase()}`,
    name: metadata.name,
    title: metadata.title || metadata.name,
    description: metadata.description || '',
    tags: metadata.tags || [],
    type: spec.type || '',
    owner: spec.owner || '',
    resourceType: metadata.annotations?.['platform.io/resource-type'] || null
  };
}

export class BackstageClient {
  constructor({
    baseUrl = process.env.BACKSTAGE_BASE_URL || 'http://localhost:7007',
    tokenProvider = () => {throw new Error('Authenticated user token required')},
    allowedProxyPrefixes = (process.env.BACKSTAGE_PROXY_ALLOWLIST || '/demo-options/').split(',').map(s => s.trim()),
    fetchFn = fetch
  } = {}) {
    this.base = safeBaseUrl(baseUrl);
    this.tokenProvider = tokenProvider;
    this.allowedProxyPrefixes = allowedProxyPrefixes.filter(p => /^\/[a-zA-Z0-9/_-]+\/$/.test(p) && !p.includes('..'));
    this.fetchFn = fetchFn;
  }

  async json(path, searchParams) {
    if (!path.startsWith('/api/')) throw new Error('Only Backstage API paths are allowed');
    const url = new URL(path, this.base);
    if (searchParams) for (const [key, value] of Object.entries(searchParams)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    const headers = { Accept: 'application/json' };
    const token = this.tokenProvider();
    if(typeof token!=='string'||!token)throw new Error('Authenticated user token required');
    headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(12000)
      });
    } catch (error) {
      throw new Error(`Backstage is unreachable: ${error.message}`);
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Backstage returned ${response.status}. Check the authenticated user's token/permissions; do not use an admin bypass.`);
      }
      throw new Error(`Backstage GET ${url.pathname} returned HTTP ${response.status}`);
    }
    const limit=1048576;
    const length=Number(response.headers.get('content-length'));
    if(Number.isFinite(length)&&length>limit){await response.body?.cancel();throw new Error('Backstage response exceeded the safety limit');}
    const parts=[];let total=0;
    if(response.body)for await (const part of response.body){
      total+=part.byteLength;
      if(total>limit){await response.body.cancel().catch(()=>{});throw new Error('Backstage response exceeded the safety limit');}
      parts.push(Buffer.from(part));
    }
    const body=Buffer.concat(parts).toString('utf8');
    try { return JSON.parse(body); } catch { throw new Error('Backstage response was not JSON'); }
  }

  async listTemplates({ query = '', maxResults = 50, offset = 0 } = {}) {
    const normalizedLimit = Math.min(Math.max(Number(maxResults) || 50, 1), 100);
    const start = Math.min(2000, Math.max(0, Math.trunc(Number(offset) || 0)));
    const templates = [];
    const seen = new Set();
    const seenCursors = new Set();
    let cursor;
    let truncated = false;

    // We paginate server-side rather than assuming there will always be 12 templates.
    for (let pageNo = 0; pageNo < 20; pageNo++) {
      const params = cursor ? { cursor } : { filter: 'kind=template', limit: 100, fields: 'kind,metadata.name,metadata.namespace,metadata.title,metadata.description,metadata.tags,metadata.annotations,spec.type,spec.owner' };
      const page = await this.json('/api/catalog/entities/by-query', params);
      if (!Array.isArray(page.items)) throw new Error('Unexpected Catalog response shape');
      for (const entity of page.items) {
        if (entity?.kind?.toLowerCase() === 'template' && typeof entity.metadata?.name === 'string') {
          const item = compactTemplate(entity);
          try { parseTemplateRef(item.ref); } catch { continue; }
          if (!seen.has(item.ref)) { templates.push(item); seen.add(item.ref); }
        }
      }
      const next = page.pageInfo?.nextCursor;
      if (!next) break;
      if (typeof next !== 'string' || seenCursors.has(next) || pageNo === 19) { truncated = true; break; }
      seenCursors.add(next);
      cursor = next;
    }
    const q = query.trim().toLocaleLowerCase();
    const scored = templates.map(item => {
      const title = item.title.toLocaleLowerCase();
      const name = item.name.toLocaleLowerCase();
      const other = `${item.description} ${item.tags.join(' ')} ${item.type} ${item.resourceType || ''}`.toLocaleLowerCase();
      const score = q ? (title.includes(q) ? 5 : 0) + (name.includes(q) ? 5 : 0) + (other.includes(q) ? 2 : 0) : 1;
      return { item, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title) || a.item.ref.localeCompare(b.item.ref));
    const end = start + normalizedLimit;
    return { templates: scored.slice(start, end).map(x => x.item), matched: scored.length,
      offset: start, nextOffset: end < scored.length ? end : null,
      truncated: truncated || end < scored.length, scanTruncated: truncated,
      scope: 'catalog_visible', note: 'Live Catalog results for the authenticated user. Visibility does not imply execute permission. If scanTruncated is true, matched is a lower bound. Keyword matching is not semantic.' };
  }

  /** Explicit allowlist discovery: look up only permitted template refs using THIS user token.
   * Does not list all Catalog entries or allow blocked templates to leak via search.
   */
  async listApprovedTemplates(refs, {query='',maxResults=30,offset=0}={}) {
    if(!Array.isArray(refs)||refs.length>100)throw new Error('Invalid allowed template list');
    const templates=[];
    let index=0;
    const workers=Array.from({length:Math.min(4,refs.length)},async()=>{
      while(index<refs.length){
        const ref=refs[index++];
        const {namespace,name}=parseTemplateRef(ref);
        let entity;
        try{entity=await this.json(`/api/catalog/entities/by-name/template/${namespace}/${name}`);}
        catch(error){
          if(/(?:returned (401|403)|HTTP 404)/.test(error.message))continue;
          throw error;
        }
        if(entity?.kind?.toLowerCase()!=='template')continue;
        const meta=entity.metadata??{};
        if((meta.namespace||'default').toLowerCase()!==namespace||String(meta.name||'').toLowerCase()!==name)continue;
        templates.push(compactTemplate(entity));
      }
    });
    await Promise.all(workers);
    const q=String(query).trim().toLowerCase();
    const result=templates.map(item=>{
      const title=String(item.title).toLowerCase();
      const name=String(item.name).toLowerCase();
      const other=`${item.description} ${(item.tags||[]).join(' ')} ${item.type} ${item.resourceType||''}`.toLowerCase();
      const score=q?(title.includes(q)?5:0)+(name.includes(q)?5:0)+(other.includes(q)?2:0):1;
      return {item,score};
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.item.ref.localeCompare(b.item.ref));
    const limit=Math.min(Math.max(Number(maxResults)||30,1),100);
    const start=Math.min(2000,Math.max(0,Math.trunc(Number(offset)||0)));
    const end=start+limit;
    return {templates:result.slice(start,end).map(x=>x.item),matched:result.length,truncated:end<result.length,
      offset:start,nextOffset:end<result.length?end:null,scanTruncated:false,scope:'ai_approved_and_visible',
      note:'Catalog results are limited to explicitly approved templates visible to this user.'};
  }

  async getTemplateSchema(templateRef) {
    const { namespace, name } = parseTemplateRef(templateRef);
    // Do not rely on Scaffolder returning a schema to imply Catalog visibility.
    // Query Catalog using this same user's token; a 401/403/404 aborts here.
    const entity = await this.json(`/api/catalog/entities/by-name/template/${namespace}/${name}`);
    if(entity?.kind?.toLowerCase()!=='template')throw new Error('Template not available to this user');
    const schema = await this.json(`/api/scaffolder/v2/templates/${namespace}/template/${name}/parameter-schema`);
    if (!Array.isArray(schema.steps)) throw new Error('Unexpected Scaffolder parameter schema response');
    return { templateRef: `template:${namespace}/${name}`, schemaRevision:schemaRevision(schema), ...schema };
  }

  async describeTemplateForm(templateRef) {
    const schema = await this.getTemplateSchema(templateRef);
    return schemaToFormPlan(schema);
  }

  async resolveDynamicOptions({ templateRef, fieldName, selectedValues = {} }) {
    const data = await this.getTemplateSchema(templateRef);
    const { field } = getFieldAtPath(data.steps, fieldName);
    if (field['ui:field'] !== 'DynamicSelect') throw new Error(`Field ${fieldName} is not DynamicSelect`);

    const opts = field['ui:options'] || {};
    const proxyPath = opts.proxyPath;
    if (typeof proxyPath !== 'string' || !/^\/[a-zA-Z0-9/_-]+$/.test(proxyPath) || proxyPath.includes('..')) {
      throw new Error('DynamicSelect has no safe static proxyPath; a dedicated field adapter is required');
    }
    if (!this.allowedProxyPrefixes.some(prefix => proxyPath.startsWith(prefix))) {
      throw new Error(`Proxy path ${proxyPath} is not allowlisted in BACKSTAGE_PROXY_ALLOWLIST`);
    }
    if (!selectedValues || Array.isArray(selectedValues) || typeof selectedValues !== 'object') {
      throw new Error('selectedValues must be an object of previously chosen field values');
    }
    if (Object.keys(selectedValues).length > 40) throw new Error('Too many selected field values');

    // Local-value-only context: never build an arbitrary URL or query string from model input.
    const normalized = {};
    const parent = fieldName.includes('.') ? fieldName.slice(0, fieldName.lastIndexOf('.')) : '';
    const dependencies = Array.isArray(opts.dependsOn) ? opts.dependsOn.map(dep => {
      if (!/^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/.test(dep)) {
        throw new Error('Schema has invalid dependsOn field name');
      }
      return dep.includes('.') ? dep : (parent ? `${parent}.${dep}` : dep);
    }) : [];
    for (const name of dependencies) {
      const candidate = Object.prototype.hasOwnProperty.call(selectedValues, name)
        ? selectedValues[name] : readDotPath(selectedValues, name);
      if (candidate !== undefined) {
        if (!['string', 'number'].includes(typeof candidate) || String(candidate).length > 200) {
          throw new Error(`Invalid selected value for ${name}`);
        }
        normalized[name] = candidate;
      }
    }
    const missing = dependencies.filter(name => normalized[name] === undefined);
    if (missing.length) {
      return { templateRef, fieldName, needsInput: true, missingDependencies: missing, options: [], note: 'Collect parent values first, then call again.' };
    }

    const response = await this.json(`/api/proxy${proxyPath}`);
    const treePath = opts.treePath;
    if (!treePath) {
      const options = normalizeFlatOptions(response, { fieldName });
      return { templateRef, fieldName, proxyPath, options,
        note: 'Normalized live options; verify against Backstage before any future submission. Read-only POC.' };
    }
    const treeRoot = readDotPath(response, treePath);
    if (treeRoot === undefined) {
      throw new Error(`DynamicSelect treePath ${treePath} is absent in proxy response`);
    }
    const chosen = resolveHierarchicalOptions(treeRoot, [...dependencies, fieldName], normalized);
    if (Array.isArray(chosen)) {
      return { templateRef, fieldName, proxyPath, dependencies, options: chosen,
        note: 'Structured hierarchy resolved against selected parent values. Recheck before future submission.' };
    }
    return { templateRef, fieldName, proxyPath, needsInput: true,
      missingDependencies: [chosen.missingDependency], options: [] };
  }}
