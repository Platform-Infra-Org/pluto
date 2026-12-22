import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { stringifyEntityRef, type Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';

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
  const { formData, onChange, uiSchema, schema, idSchema, kind } = props;
  const catalog = useApi(catalogApiRef);
  const options = (uiSchema?.['ui:options'] ?? {}) as UiOptions;
  const displayField = options.displayField;
  const namespace = 'default';
  const [choices, setChoices] = useState<IdentityOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [catalogOnly, setCatalogOnly] = useState(true);
  const id = idSchema?.$id ?? `catalog-${kind.toLowerCase()}`;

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
    setError(undefined);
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
          setError(
            `Could not load catalog ${kind.toLowerCase()}s: ${
              e instanceof Error ? e.message : String(e)
            }`,
          );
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
          {schema.title}
          {props.required && <span aria-hidden="true"> *</span>}
        </label>
      )}
      {options.showCatalogOnlyToggle && (
        <div className="sc-catalog-picker-mode">
          <button
            type="button"
            role="switch"
            aria-checked={catalogOnly}
            aria-label="Catalog-only selection"
            className="sc-catalog-picker-mode__switch"
            onClick={toggleCatalogOnly}
          >
            <span className="sc-catalog-picker-mode__track" aria-hidden="true">
              <span className="sc-catalog-picker-mode__thumb" />
            </span>
            <span>Catalog only</span>
          </button>
          <span className="sc-muted">
            {catalogOnly
              ? 'Free text is disabled; choose a catalog entry.'
              : 'Free-text entry is enabled.'}
          </span>
        </div>
      )}
      {catalogOnly ? (
        <select
          id={id}
          className="sc-select"
          value={typeof formData === 'string' ? formData : ''}
          onChange={event => onChange(event.target.value || undefined)}
          disabled={loading || Boolean(error) || choices.length === 0}
          required={Boolean(props.required)}
          aria-describedby={
            schema?.description ? `${id}-description` : undefined
          }
        >
          <option value="">
            {loading
              ? `Loading ${kind.toLowerCase()}s…`
              : options.placeholder ?? `Select a ${kind.toLowerCase()}…`}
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
          placeholder={`Enter ${kind.toLowerCase()} name…`}
          required={Boolean(props.required)}
          aria-describedby={
            schema?.description ? `${id}-description` : undefined
          }
        />
      )}
      {error && catalogOnly && (
        <div role="alert" style={{ color: 'hsl(var(--sc-destructive))' }}>
          {error}
        </div>
      )}
      {catalogOnly && !loading && !error && choices.length === 0 && (
        <div className="sc-muted" role="status">
          No {kind.toLowerCase()}s found in the “{namespace}” namespace.
        </div>
      )}
      {schema?.description && (
        <div
          id={`${id}-description`}
          className="sc-muted"
          style={{ fontSize: 'var(--sc-type-support-size)', lineHeight: 'var(--sc-type-support-line)', marginTop: 'var(--sc-space-1)' }}
        >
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
