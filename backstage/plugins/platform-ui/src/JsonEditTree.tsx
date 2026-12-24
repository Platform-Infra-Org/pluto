import { useEffect, useRef, useState } from 'react';
import { Field, Input, Select } from './components';
import { Leaf, pathKey } from './deepEdits';
import { formatCount, usePlutoLanguage } from './language';

/**
 * The read-only JSON viewer's shape, with an input at every leaf.
 *
 * Deliberately the same furniture as `JsonTree` — the same chevrons, the same
 * `sc-json-*` classes, the same "top two levels open" default — because the
 * edit dialog and the resource-data tab show the same document, and a person
 * moving between them should not have to re-learn where anything is.
 *
 * Containers are structure, not values: they toggle, they never edit. Adding or
 * removing keys is out of scope on purpose — the document's shape is the
 * workflow's contract.
 */

type Json = unknown;

const isBranch = (v: Json): boolean => v !== null && typeof v === 'object';

interface NodeProps {
  name?: string;
  value: Json;
  path: Array<string | number>;
  depth: number;
  /** undefined = per-node default; true/false = force expand/collapse (all). */
  forceOpen?: boolean;
  /** Incremented whenever an expand/collapse-all command fires. */
  forceGen: number;
  leaves: Map<string, Leaf>;
  fields: Record<string, string>;
  errors: Record<string, string>;
  onChange: (key: string, value: string) => void;
  isHebrew: boolean;
  locale: string;
  t: (english: string) => string;
}

function EditNode({
  name,
  value,
  path,
  depth,
  forceOpen,
  forceGen,
  leaves,
  fields,
  errors,
  onChange,
  isHebrew,
  locale,
  t,
}: NodeProps) {
  // Same default as the viewer: the top two levels open, deeper collapsed, so a
  // large document opens tidy rather than as a wall of inputs.
  const [open, setOpen] = useState(forceOpen ?? depth < 2);

  useEffect(() => {
    if (forceOpen !== undefined) setOpen(forceOpen);
  }, [forceOpen, forceGen]);

  if (!isBranch(value)) {
    const key = pathKey(path);
    const leaf = leaves.get(key);
    const errText = errors[key] ? t(errors[key]) : undefined;
    const isBool = leaf?.type === 'boolean';
    const currentVal = fields[key] ?? '';
    return (
      <div className="sc-json-row sc-json-edit-row">
        <Field
          label={
            <>
              {name ?? ''}
              {leaf && leaf.type !== 'string' && (
                <span className="sc-muted"> ({leaf.type})</span>
              )}
            </>
          }
          error={
            errText ? (
              <span dir="auto">{errText}</span>
            ) : undefined
          }
        >
          {({ id, describedBy, invalid }) =>
            isBool && (currentVal === 'true' || currentVal === 'false') ? (
              <Select
                id={id}
                value={currentVal}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={e => onChange(key, e.target.value)}
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </Select>
            ) : (
              <Input
                id={id}
                value={currentVal}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={e => onChange(key, e.target.value)}
              />
            )
          }
        </Field>
      </div>
    );
  }

  const array = Array.isArray(value);
  const entries: Array<[string, Json]> = array
    ? (value as Json[]).map((v, i) => [String(i), v])
    : Object.entries(value as Record<string, Json>);
  const openTok = array ? '[' : '{';
  const closeTok = array ? ']' : '}';

  // An empty container has nothing to toggle and no fields inside it. Showing
  // it as a dead chevron reads as broken, so it renders as a plain row that
  // says what it is — the key exists, it just holds nothing.
  if (entries.length === 0) {
    return (
      <div className="sc-json-row">
        {name !== undefined && <span className="sc-json-key">{name}: </span>}
        <span className="sc-json-punc">
          {openTok}
          {closeTok}
        </span>
      </div>
    );
  }

  const summary = formatCount(
    entries.length,
    isHebrew,
    { enOne: 'field', enMany: 'fields', heOne: 'שדה אחד', heMany: 'שדות' },
    locale,
  );

  return (
    <div className="sc-json-branch">
      <button
        type="button"
        className="sc-json-row sc-json-toggle sc-json-toggle-btn"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <span className="sc-json-chevron">{open ? '▾' : '▸'}</span>
        {name !== undefined && <span className="sc-json-key">{name}: </span>}
        <span className="sc-json-punc">{openTok}</span>
        {!open && (
          <span className="sc-json-collapsed">
            {' '}
            {summary} {closeTok}
          </span>
        )}
      </button>
      {open && (
        <div className="sc-json-children">
          {entries.map(([k, v]) => (
            <EditNode
              key={k}
              name={k}
              value={v}
              path={[...path, array ? Number(k) : k]}
              depth={depth + 1}
              forceOpen={forceOpen}
              forceGen={forceGen}
              leaves={leaves}
              fields={fields}
              errors={errors}
              onChange={onChange}
              isHebrew={isHebrew}
              locale={locale}
              t={t}
            />
          ))}
        </div>
      )}
      {open && (
        <div className="sc-json-row">
          <span className="sc-json-punc">{closeTok}</span>
        </div>
      )}
    </div>
  );
}

export function JsonEditTree({
  data,
  leaves,
  fields,
  errors,
  onChange,
}: {
  data: Record<string, unknown>;
  leaves: Leaf[];
  fields: Record<string, string>;
  errors: Record<string, string>;
  onChange: (key: string, value: string) => void;
}) {
  const { isHebrew, locale, t } = usePlutoLanguage();
  const [gen, setGen] = useState(0);
  const [forceOpen, setForceOpen] = useState<boolean | undefined>(undefined);
  const set = (o: boolean) => {
    setForceOpen(o);
    setGen(g => g + 1);
  };

  // Expand everything only when a NEW validation error key appears (not when
  // the user fixes one of multiple errors, which shouldn't re-open branches
  // they collapsed).
  const errorKeys = Object.keys(errors);
  const sig = errorKeys.slice().sort().join('|');
  const prevKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const prev = prevKeysRef.current;
    if (errorKeys.some(k => !prev.has(k))) {
      set(true);
    }
    prevKeysRef.current = new Set(errorKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const byKey = new Map(leaves.map(l => [pathKey(l.path), l]));

  return (
    <div className="sc-json">
      <div className="sc-json-bar">
        <button
          type="button"
          className="sc-btn sc-btn-outline sc-btn-sm"
          onClick={() => set(true)}
        >
          {t('Expand all')}
        </button>
        <button
          type="button"
          className="sc-btn sc-btn-outline sc-btn-sm"
          onClick={() => set(false)}
        >
          {t('Collapse all')}
        </button>
      </div>
      {errorKeys.length > 0 && (
        <p className="sc-field-error" style={{ marginBottom: 10 }}>
          {t('Please fix the following errors')}
        </p>
      )}
      {/* Always left to right, as JsonTree: JSON mirrored under dir="rtl" is
          unreadable. */}
      <div dir="ltr">
        <EditNode
          value={data}
          path={[]}
          depth={0}
          forceOpen={forceOpen}
          forceGen={gen}
          leaves={byKey}
          fields={fields}
          errors={errors}
          onChange={onChange}
          isHebrew={isHebrew}
          locale={locale}
          t={t}
        />
      </div>
    </div>
  );
}
