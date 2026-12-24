import { useEffect, useRef, useState } from 'react';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { appLanguageApiRef } from '@backstage/frontend-plugin-api';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';
import type { CustomFieldValidator } from '@backstage/plugin-scaffolder-react';
import {
  Fieldset,
  InlineError,
  isQuotaEnabled,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { blockNonDigits, isWholeNumber } from './wholeNumber';
import {
  Limits,
  platformConfigApiRef,
  QuotaView,
} from '../../platformConfigApi';

export const QUOTA_RESOURCES = [
  { key: 'cpuCores', name: 'CPU', label: 'CPU (cores)', unit: 'cores' },
  { key: 'memoryGib', name: 'Memory', label: 'Memory (GiB)', unit: 'GiB' },
  { key: 'storageGib', name: 'Storage', label: 'Storage (GiB)', unit: 'GiB' },
] as const;

const ZERO: Limits = { cpuCores: 0, memoryGib: 0, storageGib: 0 };

/** Per input: why the value can't be submitted, or undefined. */
function limitError(
  value: number | undefined,
  current: number | undefined,
  unit: string,
  isHebrew = false,
): string | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    return isHebrew
      ? 'יש להזין מספר שלם, 0 ומעלה.'
      : 'Must be a whole number, 0 or more';
  }
  if (current !== undefined && value < current) {
    return isHebrew
      ? `לא ניתן לבקש פחות מהמכסה הנוכחית (${current} ${unit}).`
      : `Can't be lower than the current ${current} ${unit}`;
  }
  return undefined;
}

const HEBREW_NAMES: Record<string, string> = {
  CPU: 'מעבד',
  Memory: 'זיכרון',
  Storage: 'אחסון',
};

/**
 * Every reason the value can't be submitted. A quota request only raises
 * limits; admins lower them directly in Admin › Quota management.
 */
export function limitErrors(
  value: Partial<Limits> | undefined,
  current: Limits | undefined,
  isHebrew = false,
): string[] {
  return QUOTA_RESOURCES.flatMap(r => {
    const e = limitError(value?.[r.key], current?.[r.key], r.unit, isHebrew);
    const label = isHebrew
      ? `${HEBREW_NAMES[r.name] ?? r.name} (${r.unit})`
      : r.label;
    return e ? [`${label}: ${e}`] : [];
  });
}

/** The picked project and location, from the whole step's form data. */
function picked(formData: Record<string, unknown> | undefined) {
  const project = formData?.project;
  const location = formData?.location;
  return typeof project === 'string' &&
    project &&
    typeof location === 'string' &&
    location
    ? { project, location }
    : undefined;
}

/**
 * Blocks submit against the live quota. The form's own check is advisory —
 * the `quota:set` handler checks again at approval, against the quota then.
 */
export const validateQuotaLimits: CustomFieldValidator<
  Partial<Limits>
> = async (data, validation, { apiHolder, formData }) => {
  const where = picked(formData);
  let current: Limits | undefined;
  if (where) {
    const quotas = await apiHolder
      .get(platformConfigApiRef)
      ?.getQuotas(where.project)
      .catch(() => undefined);
    current = quotas
      ? quotas.find(q => q.location === where.location)?.limits ?? ZERO
      : undefined;
  }
  const langApi = apiHolder.get(appLanguageApiRef);
  const isHebrew = Boolean(
    typeof langApi?.getLanguage === 'function' &&
      langApi.getLanguage().language.startsWith('he'),
  );
  for (const e of limitErrors(data, current, isHebrew)) validation.addError(e);
};

/**
 * `ui:field: QuotaLimits` — the current quota for the step's `project` and
 * `location`, and the new limits as `{cpuCores, memoryGib, storageGib}`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function QuotaLimitsFieldComponent(props: any) {
  const { t } = usePlutoLanguage();
  if (!isQuotaEnabled(useApi(configApiRef))) {
    return <div className="sc sc-muted">{t('Quotas are turned off')}</div>;
  }
  return <QuotaLimitsInputs {...props} />;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function QuotaLimitsInputs(props: any) {
  const { isHebrew, t } = usePlutoLanguage();
  const {
    formData,
    onChange,
    registry,
    idSchema,
    schema,
    required,
    disabled,
    readonly,
  } = props;
  // Same as DynamicSelectField: under Backstage's Stepper the formContext (and
  // its whole-step formData) is on `registry`, not the top-level prop.
  const formContext = props.formContext ?? registry?.formContext;
  const where = picked(formContext?.formData);
  const key = where ? `${where.project}\n${where.location}` : undefined;
  const api = useApi(platformConfigApiRef);
  const [current, setCurrent] = useState<{ key: string; view: QuotaView }>();
  const [error, setError] = useState<string>();
  // Values present at mount belong to the project+location at mount (e.g.
  // back from the review step): only a change of either replaces them. The
  // form starts an object field as `{}`, which holds nothing typed.
  const typed =
    !!formData &&
    QUOTA_RESOURCES.some(r => typeof formData[r.key] === 'number');
  const prefilledFor = useRef(typed ? key : undefined);

  useEffect(() => {
    if (!where) return undefined;
    const { project, location } = where;
    let active = true;
    setError(undefined);
    api
      .getQuotas(project)
      .then(quotas => {
        if (!active) return;
        const view = quotas.find(q => q.location === location) ?? {
          location,
          label: location,
          limits: ZERO,
          used: {
            cpuCores: null,
            memoryGib: null,
            storageGib: null,
            syncedAt: null,
          },
          usageStale: false,
        };
        setCurrent({ key: `${project}\n${location}`, view });
      })
      .catch(e => active && setError(String(e?.message ?? e)));
    return () => {
      active = false;
    };
    // `where` is rebuilt every render; its parts are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, where?.project, where?.location]);

  const view = current && current.key === key ? current.view : undefined;

  useEffect(() => {
    if (!view || !key || prefilledFor.current === key) return;
    prefilledFor.current = key;
    onChange({ ...view.limits });
  }, [view, key, onChange]);

  const id = String(idSchema?.$id ?? 'quota-limits');
  const value = (formData ?? {}) as Partial<Limits>;
  const set = (k: keyof Limits, raw: string) =>
    onChange({ ...value, [k]: raw === '' ? undefined : Number(raw) });

  const legendTitle =
    typeof schema?.title === 'string' && schema.title.trim()
      ? t(schema.title.trim())
      : t('New limits');

  return (
    <div className="sc">
      <Fieldset
        legend={legendTitle}
        hint={schema?.description}
        required={Boolean(required)}
      >
        {!where && (
          <div className="sc-muted">
            {t('Pick a project and location to see the current quota.')}
          </div>
        )}
        {where && error && <InlineError>{error}</InlineError>}
        {where && !error && !current && (
          <div className="sc-muted">{t('Loading…')}</div>
        )}
        {/* After a failed fetch the inputs stay usable without a minimum: the
            quota:set handler still refuses a decrease at approval. */}
        {/* Once shown, the box stays while another project or location loads:
            the old numbers stay until the new ones arrive, rather than the box
            being swapped for "Loading…" and rebuilt. */}
        {where && (current || error) && (
          <div className="sc-quota-limits" aria-busy={!view && !error}>
            {QUOTA_RESOURCES.map(r => {
              const v = value[r.key];
              const cur = view?.limits[r.key];
              const shown = cur ?? current?.view.limits[r.key];
              const err =
                v === undefined
                  ? undefined
                  : limitError(v, cur, r.unit, isHebrew);
              const delta =
                typeof v === 'number' &&
                typeof cur === 'number' &&
                !err &&
                v > cur
                  ? v - cur
                  : undefined;
              const currentLabel = isHebrew ? (
                <>
                  {t('current')}{' '}
                  <bdi dir="ltr" translate="no">
                    {shown} {r.unit}
                  </bdi>
                </>
              ) : (
                `${t('current')} ${shown}`
              );
              return (
                <div key={r.key} className="sc-field">
                  <label className="sc-label" htmlFor={`${id}_${r.key}`}>
                    {isHebrew ? (
                      <>
                        {t(r.name)} (
                        <bdi dir="ltr" translate="no">
                          {r.unit}
                        </bdi>
                        )
                      </>
                    ) : (
                      r.label
                    )}
                  </label>
                  <div className="sc-quota-limit-row">
                    <span className="sc-muted sc-quota-limit-current">
                      {shown !== undefined && !error && currentLabel}
                    </span>
                    <input
                      id={`${id}_${r.key}`}
                      className="sc-input"
                      dir="ltr"
                      type="number"
                      inputMode="numeric"
                      step={1}
                      min={cur}
                      disabled={Boolean(disabled)}
                      readOnly={Boolean(readonly)}
                      value={v ?? ''}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `${id}_${r.key}_err` : undefined}
                      onKeyDown={blockNonDigits}
                      onChange={e =>
                        isWholeNumber(e.target.value) &&
                        set(r.key, e.target.value)
                      }
                    />
                    {delta !== undefined && (
                      <span className="sc-quota-delta">
                        <bdi dir="ltr" translate="no">
                          +{delta} {r.unit}
                        </bdi>
                      </span>
                    )}
                  </div>
                  {err && (
                    <InlineError id={`${id}_${r.key}_err`}>{err}</InlineError>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Fieldset>
    </div>
  );
}

/** Registered from this plugin because it needs `platformConfigApiRef`. */
export const quotaLimitsFormField = FormFieldBlueprint.make({
  name: 'quota-limits',
  params: {
    field: async () =>
      createFormField({
        name: 'QuotaLimits',
        component: QuotaLimitsFieldComponent,
        validation: validateQuotaLimits,
      }),
  },
});
