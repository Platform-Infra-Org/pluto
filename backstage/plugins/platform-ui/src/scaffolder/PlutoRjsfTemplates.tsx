import {
  Fragment,
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  canExpand,
  type ArrayFieldTemplateProps,
  type ErrorListProps,
  type FieldErrorProps,
  type ObjectFieldTemplateProps,
  type RJSFSchema,
  type RJSFValidationError,
  type TitleFieldProps,
  type UiSchema,
} from '@rjsf/utils';
import AddIcon from '@material-ui/icons/Add';
import ArrowDownwardIcon from '@material-ui/icons/ArrowDownward';
import ArrowUpwardIcon from '@material-ui/icons/ArrowUpward';
import DeleteOutlineIcon from '@material-ui/icons/DeleteOutline';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import FileCopyOutlinedIcon from '@material-ui/icons/FileCopyOutlined';
import { usePlutoFormLanguage } from './formLanguage';

type AnyObj = Record<string, unknown>;

const isObj = (v: unknown): v is AnyObj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Tracks array nesting depth cleanly without brittle `$id` string splitting. */
const ArrayDepthContext = createContext(0);
/** True only for the immediate object rendered inside a collapsible array item card. */
const DirectArrayItemContext = createContext(false);

const FULL_WIDTH_WIDGETS = new Set([
  'textarea',
  'radio',
  'checkboxes',
  'range',
  'file',
]);

const FULL_WIDTH_FIELDS = new Set([
  'PlatformFile',
  'QuotaLimits',
  'PlatformDropHidden',
  'PlatformSecret',
  'Secret',
  'MultiEntityPicker',
  'EntityTagsPicker',
  'RepoUrlPicker',
]);

function hasNestedErrors(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as AnyObj;
  if (Array.isArray(rec.__errors) && rec.__errors.length > 0) return true;
  return Object.entries(rec).some(
    ([key, val]) => key !== '__errors' && hasNestedErrors(val),
  );
}

function isFullWidthProperty(
  propSchema: RJSFSchema | undefined,
  propUi: UiSchema | undefined,
): boolean {
  if (!propSchema) return false;
  if (propSchema.type === 'array' || propSchema.type === 'object') return true;
  if (propSchema.type === 'boolean') return true;
  if (propSchema.properties || propSchema.dependencies) return true;
  const widget = propUi?.['ui:widget'];
  if (typeof widget === 'string' && FULL_WIDTH_WIDGETS.has(widget)) return true;
  const field = propUi?.['ui:field'];
  if (typeof field === 'string' && FULL_WIDTH_FIELDS.has(field)) return true;
  const options = propUi?.['ui:options'];
  if (isObj(options) && options.fullWidth === true) return true;
  return false;
}

function singularLabel(
  itemSchema: RJSFSchema | undefined,
  arrayTitle: string | undefined,
  fallback: string,
): string {
  if (typeof itemSchema?.title === 'string' && itemSchema.title.trim()) {
    return itemSchema.title.trim();
  }
  if (typeof arrayTitle === 'string' && arrayTitle.trim()) {
    const trimmed = arrayTitle.trim();
    if (/s$/i.test(trimmed) && trimmed.length > 3 && !/ss$/i.test(trimmed)) {
      return trimmed.slice(0, -1);
    }
    return trimmed;
  }
  return fallback;
}

function collectPropertySchemas(schema: RJSFSchema | undefined): Record<string, RJSFSchema> {
  const out: Record<string, RJSFSchema> = {};
  if (!schema || typeof schema !== 'object') return out;
  if (isObj(schema.properties)) {
    for (const [k, v] of Object.entries(schema.properties)) {
      if (isObj(v)) out[k] = v as RJSFSchema;
    }
  }
  if (isObj(schema.dependencies)) {
    for (const dep of Object.values(schema.dependencies)) {
      if (!isObj(dep)) continue;
      if (isObj(dep.properties)) {
        for (const [k, v] of Object.entries(dep.properties)) {
          if (isObj(v) && !(k in out)) out[k] = v as RJSFSchema;
        }
      }
      if (Array.isArray(dep.oneOf)) {
        for (const branch of dep.oneOf) {
          if (isObj(branch) && isObj(branch.properties)) {
            for (const [k, v] of Object.entries(branch.properties)) {
              if (isObj(v) && !(k in out)) out[k] = v as RJSFSchema;
            }
          }
        }
      }
    }
  }
  return out;
}

function humanizeSegment(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function shortPropLabel(key: string, propSchema: RJSFSchema | undefined): string {
  if (typeof propSchema?.title === 'string' && propSchema.title.trim()) {
    return propSchema.title.trim();
  }
  return humanizeSegment(key);
}

function findOneOfTitle(propSchema: RJSFSchema | undefined, val: unknown): string | undefined {
  if (!propSchema) return undefined;
  if (Array.isArray(propSchema.oneOf)) {
    for (const opt of propSchema.oneOf) {
      if (isObj(opt) && opt.const === val && typeof opt.title === 'string') {
        return opt.title;
      }
    }
  }
  if (Array.isArray(propSchema.enum) && Array.isArray((propSchema as AnyObj).enumNames)) {
    const idx = propSchema.enum.indexOf(val as never);
    const names = (propSchema as AnyObj).enumNames as unknown[];
    if (idx >= 0 && typeof names[idx] === 'string') return names[idx] as string;
  }
  return undefined;
}

function isObjectSchema(schema: RJSFSchema | undefined): boolean {
  if (!schema || typeof schema !== 'object') return false;
  return Boolean(
    schema.type === 'object' ||
      schema.properties ||
      schema.dependencies ||
      schema.oneOf ||
      schema.allOf ||
      schema.additionalProperties,
  );
}

export function summarizeArrayItem(
  itemData: unknown,
  itemSchema: RJSFSchema | undefined,
  itemUiSchema: UiSchema | undefined,
  isHebrew: boolean,
  t: (s: string, vars?: Record<string, string | number>) => string,
): string {
  if (!isObj(itemData)) return '';
  const propSchemas = collectPropertySchemas(itemSchema);
  const order = Array.isArray(itemUiSchema?.['ui:order'])
    ? (itemUiSchema['ui:order'] as string[]).filter(k => k !== '*')
    : [];
  const orderedKeys = [
    ...order.filter(k => k in itemData),
    ...Object.keys(itemData).filter(k => !order.includes(k)),
  ];

  const parts: string[] = [];
  for (const key of orderedKeys) {
    if (parts.length >= 4) break;
    const value = itemData[key];
    if (value === undefined || value === null || value === '') continue;

    const pSchema = propSchemas[key];
    const pUi = isObj(itemUiSchema?.[key]) ? (itemUiSchema![key] as UiSchema) : undefined;
    const fieldName = typeof pUi?.['ui:field'] === 'string' ? pUi['ui:field'].toLowerCase() : '';
    const widgetName = typeof pUi?.['ui:widget'] === 'string' ? pUi['ui:widget'].toLowerCase() : '';
    if (fieldName.includes('secret') || widgetName === 'password') continue;

    const label = shortPropLabel(key, pSchema);

    if (typeof value === 'boolean') {
      if (value) parts.push(label);
      continue;
    }

    if (Array.isArray(value)) {
      const nestedItemSchema = isObj(pSchema?.items) ? (pSchema!.items as RJSFSchema) : undefined;
      const unit = singularLabel(nestedItemSchema, pSchema?.title, t('item')).toLowerCase();
      parts.push(
        isHebrew
          ? `${value.length} ${label}`
          : `${value.length} ${value.length === 1 ? unit : `${unit}s`}`,
      );
      continue;
    }

    if (typeof value === 'number') {
      parts.push(`${label}: ${value}`);
      continue;
    }

    if (typeof value === 'string') {
      const display = findOneOfTitle(pSchema, value) ?? value;
      const compact = display.length > 26 ? `${display.slice(0, 24)}…` : display;
      parts.push(compact);
    }
  }
  return parts.join(' · ');
}

export function PlutoTitleFieldTemplate(props: TitleFieldProps) {
  const { id, title, required } = props;
  const arrayDepth = useContext(ArrayDepthContext);
  if (!title) return null;
  const baseId = typeof id === 'string' ? id.replace(/__title$/, '') : '';
  const isNested = arrayDepth > 0 || (baseId !== '' && baseId !== 'root');
  const Heading = isNested ? 'h4' : 'h3';
  return (
    <Heading id={id} className="sc-rjsf-title">
      <span>{title}</span>
      {required && (
        <span className="sc-required" aria-hidden="true">
          *
        </span>
      )}
    </Heading>
  );
}

export function PlutoFieldErrorTemplate({ errors, idSchema }: FieldErrorProps) {
  if (!errors || errors.length === 0) return null;
  const id = `${idSchema.$id}__error`;
  return (
    <div id={id} className="sc-field-error" role="alert">
      {errors.map((error, idx) => (
        <div key={idx}>{error}</div>
      ))}
    </div>
  );
}

function VmIpModeNotice({ formData }: { formData: unknown }) {
  const { t } = usePlutoFormLanguage();
  const data = isObj(formData) ? formData : {};
  const isManual = data.is_ip_static === true;
  const hasManualValues = isManual && Boolean(data.ip_address || data.default_gateway);
  const hadManualValues = useRef(hasManualValues);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (isManual) setShow(false);
    else if (hadManualValues.current) setShow(true);
    hadManualValues.current = hasManualValues;
  }, [hasManualValues, isManual]);

  return (
    <div className="sc-rjsf-mode-notice" role="status">
      {show && t('The manually entered IP address and gateway will be omitted from this request.')}
    </div>
  );
}

export function PlutoObjectFieldTemplate(props: ObjectFieldTemplateProps) {
  const {
    title,
    description,
    properties,
    required,
    disabled,
    readonly,
    formData,
    idSchema,
    schema,
    uiSchema,
    onAddClick,
    registry,
  } = props;
  const { t } = usePlutoFormLanguage();
  const TitleField = registry.templates.TitleFieldTemplate;
  const DescriptionField = registry.templates.DescriptionFieldTemplate;
  const suppressTitle = useContext(DirectArrayItemContext);
  const visibleProps = properties.filter(p => !p.hidden);
  const uiOptions = uiSchema?.['ui:options'];
  const sectionTitles = isObj(uiOptions?.sectionTitles) ? uiOptions.sectionTitles : {};

  const schemaProps = isObj(schema?.properties)
    ? (schema.properties as Record<string, RJSFSchema>)
    : {};

  const fullFlags = visibleProps.map(prop => {
    if (visibleProps.length === 1) return true;
    const pSchema = schemaProps[prop.name];
    const pUi = isObj(uiSchema?.[prop.name]) ? (uiSchema![prop.name] as UiSchema) : undefined;
    return isFullWidthProperty(pSchema, pUi);
  });

  const shortCount = fullFlags.filter(isFull => !isFull).length;
  const useTwoCol = shortCount >= 2;
  let visibleIndex = 0;
  const expandable = canExpand(schema, uiSchema, formData);

  return (
    <DirectArrayItemContext.Provider value={false}>
      <div
        className="sc-rjsf-object"
        id={idSchema?.$id}
        data-vm-network={typeof uiOptions?.removesPreviousIp === 'boolean' || undefined}
      >
        {!suppressTitle && title && (
          <TitleField
            id={`${idSchema?.$id}__title`}
            title={title}
            required={required}
            schema={schema}
            uiSchema={uiSchema}
            registry={registry}
          />
        )}
        {!suppressTitle && description && (
          <div className="sc-rjsf-desc">
            <DescriptionField
              id={`${idSchema?.$id}__description`}
              description={description}
              schema={schema}
              uiSchema={uiSchema}
              registry={registry}
            />
          </div>
        )}
        <div
          className={`sc-rjsf-object-grid ${useTwoCol ? 'sc-rjsf-grid-2' : ''}`.trim()}
        >
          {properties.map(prop => {
            if (prop.hidden) {
              return (
                <div key={prop.name} className="sc-rjsf-hidden">
                  {prop.content}
                </div>
              );
            }
            const isFull = fullFlags[visibleIndex++];
            const sectionTitle = sectionTitles[prop.name];
            return (
              <Fragment key={prop.name}>
                {typeof sectionTitle === 'string' && (
                  <h5 className="sc-rjsf-section-title sc-rjsf-col-full">
                    {sectionTitle}
                  </h5>
                )}
                <div className={`sc-rjsf-cell ${isFull ? 'sc-rjsf-col-full' : ''}`.trim()}>
                  {prop.content}
                  {prop.name === 'is_ip_static' && uiOptions?.removesPreviousIp === true && (
                    <VmIpModeNotice formData={formData} />
                  )}
                </div>
              </Fragment>
            );
          })}
        </div>
        {expandable && (
          <div className="sc-rjsf-array-footer">
            <button
              type="button"
              className="sc-rjsf-add-btn object-property-expand"
              onClick={onAddClick(schema)}
              disabled={disabled || readonly}
            >
              <AddIcon aria-hidden="true" fontSize="small" />
              <span>{t('Add item')}</span>
            </button>
          </div>
        )}
      </div>
    </DirectArrayItemContext.Provider>
  );
}

export function PlutoArrayFieldTemplate(props: ArrayFieldTemplateProps) {
  const {
    canAdd,
    className,
    disabled,
    formData,
    idSchema,
    items,
    onAddClick,
    readonly,
    required,
    schema,
    title,
    uiSchema,
    registry,
  } = props;
  const { t, isHebrew, locale } = usePlutoFormLanguage();
  const arrayDepth = useContext(ArrayDepthContext);
  const basePanelId = useId();
  const DescriptionField = registry.templates.DescriptionFieldTemplate;

  const resolvedItemSchema = useMemo(() => {
    if (!isObj(schema?.items)) return undefined;
    try {
      return registry.schemaUtils.retrieveSchema(schema.items as RJSFSchema);
    } catch {
      return schema.items as RJSFSchema;
    }
  }, [registry.schemaUtils, schema?.items]);

  const itemUiSchema = isObj(uiSchema?.items) ? (uiSchema.items as UiSchema) : undefined;
  const resolveSchemaForItem = (idx: number): RJSFSchema | undefined => {
    const raw = Array.isArray(schema?.items)
      ? (schema.items[idx] as RJSFSchema | undefined)
      : (items[idx]?.schema as RJSFSchema | undefined) ?? resolvedItemSchema;
    if (!raw || typeof raw !== 'object') return resolvedItemSchema;
    try {
      return registry.schemaUtils.retrieveSchema(raw);
    } catch {
      return raw;
    }
  };

  const itemIsObject = items.map((_, idx) => isObjectSchema(resolveSchemaForItem(idx)));
  const hasAnyObjectItem = itemIsObject.some(Boolean);
  const nested = arrayDepth > 0;
  const displayTitle = uiSchema?.['ui:title'] ?? title ?? schema?.title ?? '';
  const description = uiSchema?.['ui:description'] ?? schema?.description;
  const itemLabel = resolvedItemSchema?.title?.trim();
  const addLabel = itemLabel
    ? t('Add {item}', { item: itemLabel })
    : t('Add item');

  // Seed initial open state per item key (item 0 open, rest collapsed) so
  // reordering never swaps open/collapsed state across items.
  const [openByKey, setOpenByKey] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((item, idx) => [item.key, idx === 0])),
  );
  const prevKeysRef = useRef<Set<string>>(new Set(items.map(i => i.key)));

  // Auto-open newly added or duplicated items so the user can edit them immediately.
  useEffect(() => {
    const prev = prevKeysRef.current;
    const added = items.filter(i => !prev.has(i.key));
    if (added.length > 0) {
      setOpenByKey(cur => {
        const next = { ...cur };
        for (const item of added) next[item.key] = true;
        return next;
      });
    }
    prevKeysRef.current = new Set(items.map(i => i.key));
  }, [items]);

  const itemHasError = useMemo(
    () =>
      items.map(item =>
        hasNestedErrors(
          (item.children as { props?: { errorSchema?: unknown } })?.props
            ?.errorSchema,
        ),
      ),
    [items],
  );

  // Auto-open any item that gains validation errors.
  useEffect(() => {
    const erroredKeys = items
      .filter((_, idx) => itemHasError[idx])
      .map(i => i.key);
    if (erroredKeys.length === 0) return;
    setOpenByKey(cur => {
      let changed = false;
      const next = { ...cur };
      for (const key of erroredKeys) {
        if (next[key] !== true) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : cur;
    });
  }, [items, itemHasError]);

  const isItemOpen = (key: string, index: number): boolean => {
    if (itemHasError[index]) return true;
    if (key in openByKey) return openByKey[key];
    return index === 0;
  };

  const toggleItem = (key: string, index: number) => {
    const currentlyOpen = isItemOpen(key, index);
    setOpenByKey(cur => ({ ...cur, [key]: !currentlyOpen }));
  };

  const objectItemIndices = items
    .map((_, idx) => idx)
    .filter(idx => itemIsObject[idx]);
  const allOpen =
    objectItemIndices.length > 0 &&
    objectItemIndices.every(idx => isItemOpen(items[idx].key, idx));

  const toggleAll = () => {
    const nextVal = !allOpen;
    const next: Record<string, boolean> = {};
    for (const idx of objectItemIndices) next[items[idx].key] = nextVal;
    setOpenByKey(cur => ({ ...cur, ...next }));
  };

  const countLabel =
    items.length === 1
      ? t('1 item')
      : t('{count} items', { count: items.length.toLocaleString(locale) });

  return (
    <ArrayDepthContext.Provider value={arrayDepth + 1}>
      <section
        id={idSchema?.$id}
        className={`sc-rjsf-array ${nested ? 'sc-rjsf-array-nested' : ''} ${
          className ?? ''
        }`.trim()}
      >
        <div className="sc-rjsf-array-head">
          <div className="sc-rjsf-array-head-copy">
            <div className="sc-rjsf-array-title-row">
              {displayTitle && (
                <h4 className="sc-rjsf-array-title">
                  <span>{displayTitle}</span>
                  {required && (
                    <span className="sc-required" aria-hidden="true">
                      *
                    </span>
                  )}
                </h4>
              )}
              <span className="sc-rjsf-array-count">{countLabel}</span>
            </div>
            {description && (
              <div className="sc-rjsf-array-desc">
                <DescriptionField
                  id={`${idSchema?.$id}__description`}
                  description={description}
                  schema={schema}
                  uiSchema={uiSchema}
                  registry={registry}
                />
              </div>
            )}
          </div>
          {hasAnyObjectItem && objectItemIndices.length >= 2 && (
            <button
              type="button"
              className="sc-rjsf-toggle-all"
              onClick={toggleAll}
            >
              {allOpen ? t('Collapse all') : t('Expand all')}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="sc-rjsf-array-empty">
            <span className="sc-rjsf-array-empty-text">{t('No items yet')}</span>
            {canAdd && (
              <button
                type="button"
                className="sc-rjsf-add-btn array-item-add"
                onClick={onAddClick}
                disabled={disabled || readonly}
              >
                <AddIcon aria-hidden="true" fontSize="small" />
                <span>{addLabel}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="sc-rjsf-array-list">
            {items.map((item, idx) => {
              const currentItemSchema = resolveSchemaForItem(idx);
              if (!itemIsObject[idx]) {
                return (
                  <div key={item.key} className="sc-rjsf-primitive-row">
                    <div className="sc-rjsf-primitive-input">
                      <DirectArrayItemContext.Provider value={false}>
                        {item.children}
                      </DirectArrayItemContext.Provider>
                    </div>
                    {item.hasToolbar && (
                      <div className="sc-rjsf-item-actions">
                        {item.hasMoveUp && (
                          <button
                            type="button"
                            className="sc-rjsf-icon-btn"
                            aria-label={t('Move up')}
                            title={t('Move up')}
                            disabled={disabled || readonly || !item.hasMoveUp}
                            onClick={item.onReorderClick(item.index, item.index - 1)}
                          >
                            <ArrowUpwardIcon aria-hidden="true" fontSize="small" />
                          </button>
                        )}
                        {item.hasMoveDown && (
                          <button
                            type="button"
                            className="sc-rjsf-icon-btn"
                            aria-label={t('Move down')}
                            title={t('Move down')}
                            disabled={disabled || readonly || !item.hasMoveDown}
                            onClick={item.onReorderClick(item.index, item.index + 1)}
                          >
                            <ArrowDownwardIcon aria-hidden="true" fontSize="small" />
                          </button>
                        )}
                        {item.hasCopy && (
                          <button
                            type="button"
                            className="sc-rjsf-icon-btn"
                            aria-label={t('Duplicate item')}
                            title={t('Duplicate item')}
                            disabled={disabled || readonly}
                            onClick={item.onCopyIndexClick(item.index)}
                          >
                            <FileCopyOutlinedIcon aria-hidden="true" fontSize="small" />
                          </button>
                        )}
                        {item.hasRemove && (
                          <button
                            type="button"
                            className="sc-rjsf-icon-btn sc-rjsf-icon-btn-danger"
                            aria-label={t('Remove item')}
                            title={t('Remove item')}
                            disabled={disabled || readonly}
                            onClick={item.onDropIndexClick(item.index)}
                          >
                            <DeleteOutlineIcon aria-hidden="true" fontSize="small" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              const open = isItemOpen(item.key, idx);
              const hasErr = itemHasError[idx];
              const itemData = Array.isArray(formData) ? formData[idx] : undefined;
              const summary = summarizeArrayItem(
                itemData,
                currentItemSchema,
                itemUiSchema,
                isHebrew,
                t,
              );
              const panelId = `${basePanelId}-${idx}`;
              const thisItemLabel = singularLabel(
                currentItemSchema,
                displayTitle,
                t('item'),
              );
              const itemTitle = `${thisItemLabel} ${idx + 1}`;

              return (
                <div
                  key={item.key}
                  className={`sc-rjsf-item ${open ? 'is-open' : 'is-collapsed'} ${
                    hasErr ? 'has-error' : ''
                  }`.trim()}
                >
                  <div className="sc-rjsf-item-head">
                    <button
                      type="button"
                      className="sc-rjsf-item-toggle"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => toggleItem(item.key, idx)}
                    >
                      <ExpandMoreIcon
                        aria-hidden="true"
                        className={`sc-rjsf-chevron ${open ? 'is-open' : ''}`}
                      />
                      <span className="sc-rjsf-item-title">{itemTitle}</span>
                      {!open && summary && (
                        <span className="sc-rjsf-item-summary" title={summary}>
                          <bdi dir="auto">{summary}</bdi>
                        </span>
                      )}
                      {hasErr && (
                        <span className="sc-rjsf-item-err-badge">
                          {t('Has errors')}
                        </span>
                      )}
                    </button>
                    {item.hasToolbar && (
                      <div className="sc-rjsf-item-actions">
                        {(item.hasMoveUp || item.hasMoveDown) && (
                          <>
                            <button
                              type="button"
                              className="sc-rjsf-icon-btn"
                              aria-label={t('Move up')}
                              title={t('Move up')}
                              disabled={disabled || readonly || !item.hasMoveUp}
                              onClick={item.onReorderClick(item.index, item.index - 1)}
                            >
                              <ArrowUpwardIcon aria-hidden="true" fontSize="small" />
                            </button>
                            <button
                              type="button"
                              className="sc-rjsf-icon-btn"
                              aria-label={t('Move down')}
                              title={t('Move down')}
                              disabled={disabled || readonly || !item.hasMoveDown}
                              onClick={item.onReorderClick(item.index, item.index + 1)}
                            >
                              <ArrowDownwardIcon aria-hidden="true" fontSize="small" />
                            </button>
                          </>
                        )}
                        {item.hasCopy && (
                          <button
                            type="button"
                            className="sc-rjsf-icon-btn"
                            aria-label={t('Duplicate item')}
                            title={t('Duplicate item')}
                            disabled={disabled || readonly}
                            onClick={item.onCopyIndexClick(item.index)}
                          >
                            <FileCopyOutlinedIcon aria-hidden="true" fontSize="small" />
                          </button>
                        )}
                        {item.hasRemove && (
                          <button
                            type="button"
                            className="sc-rjsf-icon-btn sc-rjsf-icon-btn-danger"
                            aria-label={t('Remove item')}
                            title={t('Remove item')}
                            disabled={disabled || readonly}
                            onClick={item.onDropIndexClick(item.index)}
                          >
                            <DeleteOutlineIcon aria-hidden="true" fontSize="small" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    id={panelId}
                    className="sc-rjsf-item-body"
                    hidden={!open}
                  >
                    <DirectArrayItemContext.Provider value={true}>
                      {item.children}
                    </DirectArrayItemContext.Provider>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {items.length > 0 && canAdd && (
          <div className="sc-rjsf-array-footer">
            <button
              type="button"
              className="sc-rjsf-add-btn array-item-add"
              onClick={onAddClick}
              disabled={disabled || readonly}
            >
              <AddIcon aria-hidden="true" fontSize="small" />
              <span>{addLabel}</span>
            </button>
          </div>
        )}
      </section>
    </ArrayDepthContext.Provider>
  );
}

function resolvePathTitle(
  rootSchema: RJSFSchema | undefined,
  rawPath: string,
): string {
  const segments = rawPath.replace(/^\./, '').split('.').filter(Boolean);
  let cursor: RJSFSchema | undefined = rootSchema;
  const labels: string[] = [];

  for (const seg of segments) {
    const arrMatch = /^([^[]+)\[(\d+)\]$/.exec(seg);
    const key = arrMatch ? arrMatch[1] : seg;
    const propSchemas = collectPropertySchemas(cursor);
    const nextSchema = propSchemas[key];
    const label = shortPropLabel(key, nextSchema);
    if (arrMatch) {
      labels.push(`${label} #${Number(arrMatch[2]) + 1}`);
      cursor = isObj(nextSchema?.items) ? (nextSchema.items as RJSFSchema) : undefined;
    } else {
      labels.push(label);
      cursor = nextSchema;
    }
  }
  return labels.join(' › ');
}

function formatValidationError(
  err: RJSFValidationError,
  schema: RJSFSchema | undefined,
): string {
  const missingProp =
    err.name === 'required' &&
    isObj(err.params) &&
    typeof err.params.missingProperty === 'string'
      ? err.params.missingProperty
      : undefined;

  if (missingProp) {
    const base = err.property && err.property !== '.' ? `${err.property}.${missingProp}` : missingProp;
    const label = resolvePathTitle(schema, base);
    return `${label}: ${err.message ?? 'is required'}`;
  }

  if (err.property && err.property !== '.' && err.message) {
    const label = resolvePathTitle(schema, err.property);
    return `${label}: ${err.message}`;
  }

  return err.stack;
}

export function PlutoErrorListTemplate({ errors, schema }: ErrorListProps) {
  const { t } = usePlutoFormLanguage();
  if (!errors || errors.length === 0) return null;
  return (
    <div className="sc-rjsf-errors" role="alert">
      <div className="sc-rjsf-errors-title">
        {t('Please fix the following errors')}
      </div>
      <ul className="sc-rjsf-errors-list">
        {errors.map((err, idx) => (
          <li key={`${err.property ?? idx}-${idx}`}>
            <bdi dir="ltr">{formatValidationError(err, schema)}</bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const plutoRjsfTemplates = {
  ArrayFieldTemplate: PlutoArrayFieldTemplate,
  ObjectFieldTemplate: PlutoObjectFieldTemplate,
  TitleFieldTemplate: PlutoTitleFieldTemplate,
  FieldErrorTemplate: PlutoFieldErrorTemplate,
  ErrorListTemplate: PlutoErrorListTemplate,
};
