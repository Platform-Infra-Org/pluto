import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { stringifyEntityRef, type Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';
import { InlineError } from './components';
import { usePlutoLanguage } from './language';

type IdentityKind = 'User' | 'Group';
type IdentityDisplayField =
  | 'metadata.name'
  | 'metadata.title'
  | 'spec.profile.displayName'
  | 'entityRef';

interface IdentityOption {
  label: string;
  value: string;
}

interface UiOptions {
  /** Placeholder shown before a selection is made. */
  placeholder?: string;
  /** Show a switch that can open this picker for manual text entry. */
  showCatalogOnlyToggle?: boolean;
  /** Catalog entity property used for each option's visible label. */
  displayField?: IdentityDisplayField;
}

/** Build the visible Catalog label without changing the submitted short name. */
export function identityOption(
  entity: Entity,
  displayField?: IdentityDisplayField,
): IdentityOption {
  const profile = entity.spec?.profile as { displayName?: unknown } | undefined;
  const displayName =
    (typeof profile?.displayName === 'string' && profile.displayName.trim()) ||
    (typeof entity.metadata.title === 'string' &&
      entity.metadata.title.trim()) ||
    entity.metadata.name;

  const defaultField =
    entity.kind.toLowerCase() === 'user'
      ? 'metadata.name'
      : 'spec.profile.displayName';
  const selectedField = displayField ?? defaultField;
  const selectedLabels: Record<IdentityDisplayField, unknown> = {
    'metadata.name': entity.metadata.name,
    'metadata.title': entity.metadata.title,
    'spec.profile.displayName': profile?.displayName,
    entityRef: stringifyEntityRef(entity),
  };
  const selectedLabel = selectedLabels[selectedField];

  return {
    label:
      typeof selectedLabel === 'string' && selectedLabel.trim()
        ? selectedLabel.trim()
        : displayName,
    value: entity.metadata.name,
  };
}

/**
 * Scaffolder selector for catalog users or groups. The form stores the
 * entity's simple name. Templates can choose the visible label with
 * `ui:options.displayField`; the submitted form value remains the short name.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function CatalogIdentityField(props: any & { kind: IdentityKind }) {
  const {
    formData,
    onChange,
    uiSchema,
    schema,
    idSchema,
    kind,
    disabled,
    readonly,
    rawErrors,
  } = props;
  const isLocked = Boolean(disabled || readonly);
  const hasRawErrors = Array.isArray(rawErrors) && rawErrors.length > 0;
  const { isHebrew, t } = usePlutoLanguage();
  const catalog = useApi(catalogApiRef);
  const kindMany = isHebrew
    ? kind === 'User'
      ? 'משתמשים'
      : 'קבוצות'
    : `${kind.toLowerCase()}s`;
  const kindOne = isHebrew
    ? kind === 'User'
      ? 'משתמש'
      : 'קבוצה'
    : kind.toLowerCase();
  const options = (uiSchema?.['ui:options'] ?? {}) as UiOptions;
  const displayField = options.displayField;
  const namespace = 'default';
  const [choices, setChoices] = useState<IdentityOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [rawError, setRawError] = useState<string>();
  const [catalogOnly, setCatalogOnly] = useState(true);
  const id = idSchema?.$id ?? `catalog-${kind.toLowerCase()}`;
  const error = rawError
    ? isHebrew
      ? `טעינת ${kindMany} מהקטלוג נכשלה: ${rawError}`
      : `Could not load catalog ${kind.toLowerCase()}s: ${rawError}`
    : undefined;

  const toggleCatalogOnly = () => {
    const nextCatalogOnly = !catalogOnly;
    setCatalogOnly(nextCatalogOnly);
    if (nextCatalogOnly && !choices.some(choice => choice.value === formData)) {
      onChange(undefined);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRawError(undefined);
    catalog
      .getEntities({ filter: { kind, 'metadata.namespace': namespace } })
      .then(({ items }) => {
        if (active) {
          setChoices(
            items
              .map(item => identityOption(item, displayField))
              .sort((a, b) => a.label.localeCompare(b.label)),
          );
        }
      })
      .catch((e: unknown) => {
        if (active) {
          setRawError(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [catalog, kind, namespace, displayField]);

  return (
    <div className="sc">
      {schema?.title && (
        <label className="sc-label" htmlFor={id}>
          <bdi dir="auto">{schema.title}</bdi>
          {props.required && (
            <span className="sc-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {options.showCatalogOnlyToggle && (
        <div className="sc-catalog-picker-mode">
          <button
            type="button"
            role="switch"
            aria-checked={catalogOnly}
            aria-label={t('Catalog-only selection')}
            className="sc-catalog-picker-mode__switch"
            disabled={isLocked}
            onClick={toggleCatalogOnly}
          >
            <span className="sc-catalog-picker-mode__track" aria-hidden="true">
              <span className="sc-catalog-picker-mode__thumb" />
            </span>
            <span>{t('Catalog only')}</span>
          </button>
          <span className="sc-muted">
            {t(
              catalogOnly
                ? 'Free text is disabled; choose a catalog entry.'
                : 'Free-text entry is enabled.',
            )}
          </span>
        </div>
      )}
      {catalogOnly ? (
        <select
          id={id}
          className="sc-select"
          value={typeof formData === 'string' ? formData : ''}
          onChange={event => onChange(event.target.value || undefined)}
          disabled={isLocked || loading || Boolean(error) || choices.length === 0}
          required={Boolean(props.required)}
          aria-invalid={error || hasRawErrors ? true : undefined}
          aria-describedby={
            [
              schema?.description ? `${id}-description` : undefined,
              error ? `${id}-error` : hasRawErrors ? `${id}__error` : undefined,
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
        >
          <option value="">
            {loading
              ? isHebrew
                ? `טעינת ${kindMany}…`
                : `Loading ${kind.toLowerCase()}s…`
              : options.placeholder ??
                (isHebrew
                  ? `בחירת ${kindOne}…`
                  : `Select a ${kind.toLowerCase()}…`)}
          </option>
          {choices.map(choice => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="sc-input"
          type="text"
          value={typeof formData === 'string' ? formData : ''}
          onChange={event => onChange(event.target.value || undefined)}
          placeholder={
            isHebrew
              ? `הזנת שם ${kindOne}…`
              : `Enter ${kind.toLowerCase()} name…`
          }
          required={Boolean(props.required)}
          disabled={Boolean(disabled)}
          readOnly={Boolean(readonly)}
          aria-invalid={hasRawErrors ? true : undefined}
          aria-describedby={
            [
              schema?.description ? `${id}-description` : undefined,
              hasRawErrors ? `${id}__error` : undefined,
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
        />
      )}
      {error && catalogOnly && <InlineError id={`${id}-error`}>{error}</InlineError>}
      {catalogOnly && !loading && !error && choices.length === 0 && (
        <div className="sc-field-hint" role="status">
          {isHebrew ? (
            <>
              לא נמצאו {kindMany} במרחב השמות{' '}
              <bdi dir="ltr" translate="no">
                “{namespace}”
              </bdi>
              .
            </>
          ) : (
            <>
              No {kind.toLowerCase()}s found in the “{namespace}” namespace.
            </>
          )}
        </div>
      )}
      {schema?.description && (
        <div id={`${id}-description`} className="sc-field-hint" dir="auto">
          {schema.description}
        </div>
      )}
    </div>
  );
}

// Keep the hook-using field mounted as a normal React component; these thin
// wrappers also make the registered field kind explicit and stable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CatalogUserPicker(props: any) {
  return <CatalogIdentityField {...props} kind="User" />;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CatalogGroupPicker(props: any) {
  return <CatalogIdentityField {...props} kind="Group" />;
}

function makeIdentityField(
  kind: IdentityKind,
  name: string,
  component: typeof CatalogUserPicker,
) {
  return FormFieldBlueprint.make({
    name: `catalog-${kind.toLowerCase()}-picker`,
    params: {
      field: async () =>
        createFormField({
          name,
          component,
        }),
    },
  });
}

export const catalogUserFormField = makeIdentityField(
  'User',
  'CatalogUserPicker',
  CatalogUserPicker,
);
export const catalogGroupFormField = makeIdentityField(
  'Group',
  'CatalogGroupPicker',
  CatalogGroupPicker,
);
