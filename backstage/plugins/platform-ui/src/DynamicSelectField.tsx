import { useCallback, useEffect, useRef, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';
import { DynamicSelect } from './DynamicSelect';
import { InfoTooltip, InlineError } from './components';
import { ENGLISH_INFO_TERMS, usePlutoLanguage } from './language';
import { secretFormField } from './SecretField';
import { pickPath, walkTree } from './coordinateTree';
import { subscribeTree } from './treeStore';
import { fileFormField } from './FileField';
import {
  catalogGroupFormField,
  catalogUserFormField,
} from './CatalogIdentityField';
import { dropHiddenFormField } from './DropHiddenField';

interface UiOptions {
  /** Direct URL (used as-is; fetchApi still injects the Backstage user token). */
  url?: string;
  /**
   * Path under the Backstage proxy (e.g. `/my-api/regions`). Resolved against
   * the proxy backend, which forwards to the configured upstream and injects
   * that upstream's auth (headers) server-side — so secrets never reach the
   * browser. Prefer this whenever the API requires authentication.
   */
  proxyPath?: string;
  /**
   * Path to a pluto backend plugin route, `<pluginId>/<rest>` (e.g.
   * `config/coordinates/tree`). Resolved through discovery, so no proxy entry
   * is needed; the request carries the user's own Backstage token.
   */
  pluginPath?: string;
  intervalMs?: number;
  placeholder?: string;
  /**
   * Dotted path to the tree inside the response (e.g. `coordinates`), for an
   * endpoint that returns the whole hierarchy rather than one flat level.
   */
  treePath?: string;
  /**
   * Sibling field names whose values are this level's ancestors, outermost
   * first. Explicit rather than inferred from field order: a template may
   * interleave unrelated fields, and an implicit rule would break silently
   * when someone reorders the form.
   */
  dependsOn?: string[];
  /** Pick the first returned option while the field is empty. */
  autoSelectFirst?: boolean;
}

/**
 * Scaffolder custom field that renders a DynamicSelect. Referenced from a
 * template with `ui:field: DynamicSelect` and configured via `ui:options`
 * (url or proxyPath, intervalMs, placeholder). Requests go through fetchApi
 * (Backstage user token); `proxyPath` additionally routes through the Backstage
 * proxy so authenticated upstream APIs keep their credentials server-side.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function DynamicSelectFieldComponent(props: any) {
  const {
    formData,
    onChange,
    uiSchema,
    schema,
    registry,
    idSchema,
    required,
    disabled,
    readonly,
    rawErrors,
  } = props;
  const { isHebrew, t } = usePlutoLanguage();
  const title = typeof schema?.title === 'string' ? schema.title : '';
  const opts = (uiSchema?.['ui:options'] ?? {}) as UiOptions;
  // Option A: translate built-in Pluto quota fields while leaving English
  // catalog-authored template fields (like a lone Region among Space/Network)
  // in their authored language.
  const isPlutoLocalizedField = Boolean(
    opts.pluginPath?.startsWith('config/quotas/'),
  );
  const translatedTitle =
    title && isPlutoLocalizedField ? t(title) : title;
  // RJSF v5 moved the canonical formContext onto `registry`: FieldProps declares
  // `formContext?` (optional, and undefined under Backstage's Stepper) while
  // RegistryProps declares `formContext` outright, which is what RJSF's own
  // internals read. Reading only the top-level prop worked in an @rjsf theme
  // harness and silently failed in the real form — every ancestor resolved to
  // '' and every dependent level reported "Pick <parent> first" while the
  // parent plainly had a value.
  const formContext = props.formContext ?? registry?.formContext;
  const fetchApi = useApi(fetchApiRef);
  const discovery = useApi(discoveryApiRef);

  const [url, setUrl] = useState<string>();
  const [err, setErr] = useState<string>();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (opts.proxyPath) {
          const base = await discovery.getBaseUrl('proxy');
          if (active) setUrl(`${base}${opts.proxyPath}`);
        } else if (opts.pluginPath) {
          const [pluginId, ...rest] = opts.pluginPath
            .replace(/^\//, '')
            .split('/');
          const base = await discovery.getBaseUrl(pluginId);
          if (active) setUrl(`${base}/${rest.join('/')}`);
        } else if (opts.url) {
          setUrl(opts.url);
        } else {
          setErr('ui:options requires `url`, `proxyPath` or `pluginPath`');
        }
      } catch (e) {
        if (active) setErr(String(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [opts.url, opts.proxyPath, opts.pluginPath, discovery]);

  // `dependsOn` names sibling properties, so it is resolved against this
  // field's own parent object, not the form root. formContext.formData is
  // always the whole form: a template that groups the levels under an object
  // (`metadata.space`, `metadata.network`, …) puts nothing at the root, so a
  // root-only lookup found '' for every ancestor and disabled every level
  // below the first — while the first, having no ancestors to resolve, filled
  // itself in and looked healthy.
  //
  // The parent path comes from RJSF's own id (`root_metadata_space`), which is
  // the only place a field is told where it sits.
  // ponytail: '_' is also RJSF's id separator, so a parent property whose name
  // contains one resolves to nothing and falls back to the root — i.e. today's
  // behaviour, not a new break. Read idSeparator off the form if that ever
  // matters.
  const parentPath = String(idSchema?.$id ?? '')
    .replace(/^root_?/, '')
    .split('_')
    .slice(0, -1)
    .join('.');
  const autoSelectFirst =
    opts.autoSelectFirst ??
    (parentPath === 'metadata' || parentPath.startsWith('metadata.'));
  const scope = (pickPath(formContext?.formData, parentPath || undefined) ??
    formContext?.formData) as Record<string, unknown> | undefined;
  const ancestors: string[] = (opts.dependsOn ?? []).map(
    key => (scope?.[key] as string) ?? '',
  );
  const [tree, setTree] = useState<unknown>();
  // Distinct from `tree` itself: a tree that resolved to `undefined` (e.g. an
  // empty proxy response) must still count as loaded, or the clearing effect
  // below would never run.
  const [treeLoaded, setTreeLoaded] = useState(false);

  useEffect(() => {
    if (!url || !opts.treePath) return undefined;
    // Subscribe rather than fetch: the store owns the single request and the
    // single timer for this URL, so all five levels of a cascade are always
    // reading the same snapshot. `intervalMs` is honoured here — the tree is
    // polled exactly like a flat endpoint, just once for the whole cascade.
    return subscribeTree(
      url,
      opts.intervalMs,
      u =>
        fetchApi.fetch(u).then(res => {
          if (!res.ok)
            throw new Error(`${res.status} ${res.statusText}`.trim());
          return res.json();
        }),
      ({ data, error }) => {
        if (data !== undefined) {
          setTree(pickPath(data, opts.treePath));
          setTreeLoaded(true);
        }
        // A failed REFRESH keeps the last good tree and stays quiet in the
        // field itself; only a failure with nothing to fall back on replaces
        // the control with an error, because that one leaves nothing to pick.
        setErr(error && data === undefined ? error : undefined);
      },
    );
  }, [url, opts.treePath, opts.intervalMs, fetchApi]);

  // undefined = an ancestor is unset or stale, which is not the same as an
  // empty branch. The first asks for the parent; the second is a real empty list.
  const levelValues = opts.treePath ? walkTree(tree, ancestors) : undefined;
  const options = levelValues?.map(v => ({ label: v, value: v }));
  const blockedBy = opts.dependsOn?.find((_, i) => !ancestors[i]);

  // A value that survived an ancestor change points at a coordinate that no
  // longer exists; submitting it would name a resource nobody can resolve.
  // Gated on `treeLoaded` (not just `levelValues`) so a value isn't cleared
  // while the tree is still in flight — only once we actually know the
  // answer. Gated on `!blockedBy` so an ancestor the user simply hasn't
  // picked yet doesn't count as "no longer exists".
  useEffect(() => {
    if (!opts.treePath || !formData || blockedBy || !treeLoaded) return;
    if (!levelValues || !levelValues.includes(formData as string)) {
      onChange(undefined);
    }
  }, [levelValues, formData, onChange, opts.treePath, blockedBy, treeLoaded]);

  // One option is not a choice. When a level resolves to exactly one value and
  // the field is still empty, pick it: asking someone to open a dropdown to
  // confirm the only answer is friction, and in a cascade it compounds — a
  // space with one network, one region and one island would be four clicks
  // that could never have gone differently. Auto-filling those lets the reader
  // stop at the first level that actually branches.
  //
  // Only when empty, so this never overrides a deliberate pick, and never
  // fights the clearing effect above: a value it sets is by definition in the
  // list, so nothing clears it back. Once set, formData is non-empty and this
  // cannot fire again for the same level.
  // Tracks whether the user explicitly cleared an optional select so autoSelect
  // doesn't immediately re-fill it until ancestors change.
  const userClearedRef = useRef(false);
  const ancestorSig = ancestors.join('\0');
  useEffect(() => {
    userClearedRef.current = false;
  }, [ancestorSig]);

  const autoSelect = useCallback(
    (values: string[] | undefined) => {
      if (
        userClearedRef.current ||
        !values?.length ||
        (!autoSelectFirst && values.length !== 1) ||
        formData
      ) {
        return;
      }
      onChange(values[0]);
    },
    [autoSelectFirst, formData, onChange],
  );

  useEffect(() => {
    if (!opts.treePath || blockedBy || !treeLoaded) return;
    autoSelect(levelValues);
  }, [levelValues, opts.treePath, blockedBy, treeLoaded, autoSelect]);

  const id = idSchema?.$id as string | undefined;
  const hasRawErrors = Array.isArray(rawErrors) && rawErrors.length > 0;
  const descId = schema?.description && id ? `${id}-description` : undefined;
  const errorSuffix = err ? '-error' : '__error';
  const errId = id && (err || hasRawErrors) ? `${id}${errorSuffix}` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="sc">
      {title && (
        <div className="sc-term sc-label-row">
          <label className="sc-label" htmlFor={id}>
            <bdi dir="auto">{translatedTitle}</bdi>
            {required && (
              <span className="sc-required" aria-hidden="true">
                *
              </span>
            )}
          </label>
          {isHebrew && isPlutoLocalizedField && ENGLISH_INFO_TERMS.has(title) && (
            <InfoTooltip term={title} />
          )}
        </div>
      )}
      {err && <InlineError id={errId}>{err}</InlineError>}
      {!err && url && (
        <DynamicSelect
          url={url}
          inputId={id}
          options={opts.treePath ? options ?? [] : options}
          loading={Boolean(opts.treePath) && !treeLoaded && !blockedBy}
          intervalMs={opts.treePath ? undefined : opts.intervalMs}
          value={(formData as string) ?? ''}
          onChange={v => {
            userClearedRef.current = v === '';
            onChange(v || undefined);
          }}
          required={Boolean(required)}
          invalid={hasRawErrors}
          describedBy={describedBy}
          disabled={
            Boolean(disabled || readonly) ||
            (Boolean(opts.treePath) && !options)
          }
          onOptions={
            opts.treePath ? undefined : o => autoSelect(o.map(c => c.value))
          }
          placeholder={
            blockedBy
              ? t('Pick {parent} first', { parent: blockedBy })
              : opts.placeholder ?? (translatedTitle || t('Select…'))
          }
          fetcher={(u, signal) => fetchApi.fetch(u, { signal })}
        />
      )}
      {!err && !url && (
        <div className="sc-select" aria-disabled="true">
          {t('Loading…')}
        </div>
      )}
      {schema?.description && (
        <div id={descId} className="sc-field-hint" dir="auto">
          {schema.description}
        </div>
      )}
    </div>
  );
}

const dynamicSelectFormField = FormFieldBlueprint.make({
  name: 'dynamic-select',
  params: {
    field: async () =>
      createFormField({
        name: 'DynamicSelect',
        component: DynamicSelectFieldComponent,
      }),
  },
});

/** Registers Pluto's custom Scaffolder fields. Add to `features`. */
export const platformScaffolderFieldsModule = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [
    dynamicSelectFormField,
    secretFormField,
    fileFormField,
    catalogUserFormField,
    catalogGroupFormField,
    dropHiddenFormField,
  ],
});
