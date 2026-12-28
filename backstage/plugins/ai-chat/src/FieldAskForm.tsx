import { useEffect, useId, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { Button, DynamicSelect, Input } from '@internal/plugin-platform-ui';
import { useAiLanguage } from './language';
import type {
  AskField,
  Choice,
  ChoiceResult,
  FieldAsk,
  FieldKind,
  RequestDraft,
} from './types';

const CHOICE_KINDS = ['choice', 'multi-choice', 'entity', 'entities', 'tags'];
const MULTI_KINDS = ['multi-choice', 'entities', 'tags'];
const SEARCH_OVER = 12;
const SEARCH_DELAY_MS = 250;

const isSet = (v: unknown) =>
  v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** What a control holds, in the shape the draft saves. */
export const asSaved = (kind: FieldKind, v: unknown) =>
  // Not a number: sent as typed, so the server can say why.
  kind === 'number' && Number.isFinite(Number(v)) ? Number(v) : v;

/** Secrets, files and nested objects have no control in the chat. */
export const formOnly = (kind: FieldKind) =>
  ['secret', 'file', 'object'].includes(kind);

/** One field's real control. */
export function FieldControl({
  field,
  sessionId,
  value,
  parents,
  blockedBy,
  disabled,
  onChange,
}: {
  field: Pick<
    AskField,
    | 'path'
    | 'title'
    | 'kind'
    | 'required'
    | 'choices'
    | 'hasChoices'
    | 'truncated'
  >;
  sessionId: string;
  value: unknown;
  /** What the choices depend on: unsaved values, else saved; '' is cleared. */
  parents: Record<string, unknown>;
  /** Titles of the parents still to choose. */
  blockedBy: string[];
  disabled?: boolean;
  /** `label` is the picked choice's, when there is one. */
  onChange: (value: unknown, label?: string) => void;
}) {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const api = useApi(fetchApiRef);
  const id = useId();
  const blocked = blockedBy.length > 0;
  const hasChoices =
    CHOICE_KINDS.includes(field.kind) || !!field.choices || !!field.hasChoices;
  const [search, setSearch] = useState('');
  const [fetched, setFetched] = useState<{
    key: string;
    result: ChoiceResult;
  }>();
  const [long, setLong] = useState(
    !!field.truncated || (field.choices?.length ?? 0) > SEARCH_OVER,
  );
  const under = JSON.stringify(parents);
  const query = JSON.stringify([under, search]);
  // The reply's choices were built under the parents as first seen here: they
  // hold only while those stay the same and nothing is searched.
  const [builtUnder] = useState(under);
  const given = field.choices && !search && under === builtUnder;
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!hasChoices || blocked || given) return undefined;
    let live = true;
    const load = async () => {
      let result: ChoiceResult;
      try {
        const base = await discovery.getBaseUrl('ai-chat');
        const params = new URLSearchParams({
          sessionId,
          field: field.path,
          language: copy('en', 'he'),
        });
        if (search) params.set('search', search);
        if (under !== '{}') params.set('values', under);
        const response = await api.fetch(`${base}/draft/choices?${params}`);
        if (!response.ok) throw new Error(String(response.status));
        result = await response.json();
      } catch {
        result = {
          status: 'unavailable',
          reason: copy('Choices unavailable right now', 'האפשרויות לא זמינות'),
        };
      }
      if (!live) return;
      if (
        result.status === 'ok' &&
        (result.truncated || result.choices.length > SEARCH_OVER)
      )
        setLong(true);
      setFetched({ key: query, result });
    };
    const timer = setTimeout(load, search ? SEARCH_DELAY_MS : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `query` stands for parents and search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, blocked, given, hasChoices, field.path, sessionId]);

  const result = fetched?.key === query ? fetched.result : undefined;
  const choices: Choice[] =
    (given ? field.choices : result?.status === 'ok' && result.choices) || [];
  const off = disabled || blocked;
  const why = blocked
    ? copy(
        `Choose ${blockedBy.join(', ')} first`,
        `יש לבחור קודם: ${blockedBy.join(', ')}`,
      )
    : // Tags are typed freely: no list of suggestions is no problem.
      field.kind !== 'tags' &&
      result?.status === 'unavailable' &&
      result.reason;
  const picked = Array.isArray(value) ? value : [];
  const known = choices.find(c => same(c.value, value));

  const addTags = () => {
    const added = typed
      .split(',')
      .map(t => t.trim())
      .filter((t, i, all) => t && all.indexOf(t) === i && !picked.includes(t));
    setTyped('');
    setSearch('');
    if (added.length)
      onChange([...picked, ...added], [...picked, ...added].join(', '));
  };

  let control;
  if (field.kind === 'tags')
    control = (
      <>
        {picked.length > 0 && (
          <div className="platform-ai-choice-row">
            {picked.map(tag => (
              <button
                key={String(tag)}
                type="button"
                aria-label={copy(`Remove ${tag}`, `הסרת ${tag}`)}
                disabled={off}
                onClick={() => {
                  const next = picked.filter(v => v !== tag);
                  onChange(next, next.join(', '));
                }}
              >
                <bdi dir="auto">{String(tag)}</bdi> ×
              </button>
            ))}
          </div>
        )}
        <Input
          id={id}
          dir="auto"
          list={`${id}-tags`}
          placeholder={copy('Type a tag, then Enter', 'הקלידו תגית ואז Enter')}
          value={typed}
          disabled={off}
          onChange={e => {
            setTyped(e.target.value);
            if (long) setSearch(e.target.value.trim());
          }}
          onKeyDown={e => {
            if (e.key !== 'Enter' && e.key !== ',') return;
            e.preventDefault();
            addTags();
          }}
          onBlur={addTags}
        />
        <datalist id={`${id}-tags`}>
          {choices.map(c => (
            <option key={String(c.value)} value={String(c.value)} />
          ))}
        </datalist>
      </>
    );
  else if (field.kind === 'boolean')
    control = (
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={value === true}
        disabled={off}
        onChange={e => onChange(e.target.checked)}
      />
    );
  else if (hasChoices && MULTI_KINDS.includes(field.kind))
    control = (
      <div
        className="platform-ai-ask-multi"
        role="group"
        aria-label={field.title}
      >
        {/* A pick the search filtered out stays listed. */}
        {[
          ...choices,
          ...picked
            .filter(v => !choices.some(c => same(c.value, v)))
            .map(v => ({ value: v, label: String(v) })),
        ].map(c => (
          <label key={JSON.stringify(c.value)}>
            <input
              type="checkbox"
              checked={picked.some(v => same(v, c.value))}
              disabled={off}
              onChange={e => {
                const next = e.target.checked
                  ? [...picked, c.value]
                  : picked.filter(v => !same(v, c.value));
                onChange(
                  next,
                  next
                    .map(
                      v => choices.find(o => same(o.value, v))?.label ?? `${v}`,
                    )
                    .join(', '),
                );
              }}
            />
            <bdi dir="auto">{c.label}</bdi>
          </label>
        ))}
      </div>
    );
  else if (hasChoices) {
    const options = choices.map(c => ({
      value: JSON.stringify(c.value),
      label: c.label,
    }));
    if (isSet(value) && !known)
      options.push({ value: JSON.stringify(value), label: String(value) });
    control = (
      <DynamicSelect
        url=""
        options={options}
        inputId={id}
        value={isSet(value) ? JSON.stringify(value) : ''}
        disabled={off}
        onChange={v =>
          onChange(JSON.parse(v), options.find(o => o.value === v)?.label)
        }
      />
    );
  } else
    control = (
      <Input
        id={id}
        dir="auto"
        inputMode={field.kind === 'number' ? 'decimal' : undefined}
        value={isSet(value) ? String(value) : ''}
        disabled={off}
        onChange={e => onChange(e.target.value)}
      />
    );

  return (
    <>
      <label htmlFor={id}>
        <bdi>{field.title}</bdi>
        {field.required && <span aria-hidden="true"> *</span>}
      </label>
      {long && hasChoices && field.kind !== 'tags' && (
        <Input
          type="search"
          aria-label={copy(`Search ${field.title}`, `חיפוש ${field.title}`)}
          placeholder={copy('Search…', 'חיפוש…')}
          value={search}
          disabled={off}
          onChange={e => setSearch(e.target.value)}
        />
      )}
      {control}
      {why && <small>{why}</small>}
    </>
  );
}

/** The fields the assistant is asking about, as real controls. */
export function FieldAskForm({
  ask,
  sessionId,
  draft,
  disabled,
  onDraft,
  onOpenForm,
  into,
}: {
  ask: FieldAsk;
  /** Fill one item of a list (an extra machine) instead of the main fields. */
  into?: { path: string; index: number };
  sessionId: string;
  /** The conversation's draft now: fresher than what the reply carried. */
  draft?: RequestDraft;
  disabled?: boolean;
  onDraft: (draft: RequestDraft) => void;
  onOpenForm: (path?: string) => void;
}) {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const api = useApi(fetchApiRef);
  const [local, setLocal] = useState<Record<string, unknown>>({});
  const [saved, setSaved] = useState<RequestDraft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = [draft, saved].find(d => d?.templateRef === ask.templateRef);
  const list = into && current?.values[into.path];
  const items = Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
  const item = into ? items[into.index] ?? {} : undefined;
  /** `machines.cpu` is `cpu` inside its item. */
  const keyOf = (path: string) =>
    into && path.startsWith(`${into.path}.`)
      ? path.slice(into.path.length + 1)
      : path;
  /** This form's own value: the item's, or the main field's. */
  const ownValue = (path: string) =>
    item ? item[keyOf(path)] : current?.values[path];
  // An item's fields share paths with the main ones: their views are not its.
  const viewOf = (path: string) =>
    item ? undefined : current?.fields.find(f => f.path === path);
  const stateOf = (f: AskField) =>
    f.state === 'needs-form' ? f.state : viewOf(f.path)?.state ?? f.state;
  const needsForm = (f: AskField) =>
    stateOf(f) === 'needs-form' || formOnly(f.kind);
  const titleOf = (path: string) =>
    ask.fields.find(f => f.path === path)?.title ?? viewOf(path)?.title ?? path;

  const blockedBy = (f: AskField) => {
    const waitingFor = viewOf(f.path)?.waitingFor ?? f.waitingFor;
    return f.dependsOn
      .filter(dep => {
        if (dep in local) return !isSet(local[dep]);
        const parent = ask.fields.find(p => p.path === dep);
        if (isSet(ownValue(dep)) || isSet(current?.values[dep])) return false;
        return parent
          ? stateOf(parent) !== 'filled'
          : !!waitingFor?.includes(dep);
      })
      .map(titleOf);
  };

  const change = (path: string, value: unknown) => {
    setLocal(old => {
      if (same(old[path], value)) return old;
      const next = { ...old, [path]: value };
      // A new parent voids what was chosen under the old one.
      const voided = [path];
      for (const parent of voided)
        for (const f of ask.fields)
          if (f.dependsOn.includes(parent) && !voided.includes(f.path)) {
            voided.push(f.path);
            next[f.path] = '';
          }
      return next;
    });
  };

  const save = async () => {
    const values: Record<string, unknown> = {};
    const clearFields: string[] = [];
    for (const f of ask.fields) {
      if (needsForm(f)) continue;
      // An untouched required switch reads "off", so that is what is saved.
      if (!(f.path in local)) {
        if (f.kind === 'boolean' && f.required && stateOf(f) === 'missing')
          values[keyOf(f.path)] = false;
        continue;
      }
      const v = local[f.path];
      if (v === '') {
        // Emptied by hand. A changed parent's children are the server's to void.
        if (
          !item &&
          isSet(current?.values[f.path]) &&
          !f.dependsOn.some(dep => dep in local)
        )
          clearFields.push(f.path);
        continue;
      }
      values[keyOf(f.path)] = asSaved(f.kind, v);
    }
    if (!Object.keys(values).length && !clearFields.length) return;
    setBusy(true);
    setError('');
    try {
      const base = await discovery.getBaseUrl('ai-chat');
      const response = await api.fetch(`${base}/draft/edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          // An item is merged by the server into the list as it is now.
          ...(into && item
            ? { values: {}, item: { ...into, values } }
            : { values }),
          ...(ask.slot ? { draftSlot: ask.slot } : {}),
          ...(clearFields.length ? { clearFields } : {}),
          language: copy('en', 'he'),
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(
          body.error === 'draft_switched'
            ? copy(
                `This form is for Draft ${body.slot}. Open that draft first.`,
                `הטופס הזה שייך לטיוטה ${body.slot}. יש לפתוח אותה קודם.`,
              )
            : '',
        );
      }
      const next: RequestDraft = (await response.json()).draft;
      setSaved(next);
      setLocal({});
      onDraft(next);
    } catch (e) {
      setError(
        (e instanceof Error && e.message) ||
          copy(
            'Could not add to the draft. Try again.',
            'לא ניתן להוסיף לטיוטה. נסו שוב.',
          ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="platform-ai-ask"
      onSubmit={e => {
        e.preventDefault();
        void save();
      }}
    >
      {ask.fields.map(f => {
        const view = viewOf(f.path);
        const blocked = blockedBy(f);
        const state = stateOf(f);
        const reason = view ? view.reason : f.reason;
        return (
          <div
            key={f.path}
            className={`platform-ai-ask-field${
              state === 'invalid' ? ' is-invalid' : ''
            }`}
          >
            {needsForm(f) ? (
              <>
                <bdi>{f.title}</bdi>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || busy}
                  onClick={() => onOpenForm(f.path)}
                >
                  {copy('Fill this in the full form', 'מילוי בטופס המלא')}
                </Button>
              </>
            ) : (
              <FieldControl
                field={f}
                sessionId={sessionId}
                value={f.path in local ? local[f.path] : ownValue(f.path)}
                parents={Object.fromEntries(
                  f.dependsOn.map(dep => [
                    dep,
                    dep in local
                      ? local[dep]
                      : ownValue(dep) ?? current?.values[dep],
                  ]),
                )}
                blockedBy={blocked}
                disabled={disabled || busy}
                onChange={v => change(f.path, v)}
              />
            )}
            {/* "Waiting" is said by the control, from what is chosen now. */}
            {reason && state !== 'waiting' && !blocked.length && (
              <small className="platform-ai-ask-reason">{reason}</small>
            )}
          </div>
        );
      })}
      {error && <small role="alert">{error}</small>}
      {!ask.fields.every(needsForm) && (
        <Button type="submit" size="sm" disabled={disabled || busy}>
          {copy('Add to draft', 'הוספה לטיוטה')}
        </Button>
      )}
    </form>
  );
}
