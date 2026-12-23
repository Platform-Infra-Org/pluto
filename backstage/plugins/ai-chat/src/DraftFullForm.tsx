import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  scaffolderApiRef,
  SecretsContextProvider,
  useTemplateSecrets,
  type FieldExtensionOptions,
  type ReviewStepProps,
} from '@backstage/plugin-scaffolder-react';
import {
  formFieldsApiRef,
  Workflow,
  type WorkflowProps,
} from '@backstage/plugin-scaffolder-react/alpha';
import { hiddenKind, sensitiveField } from '@internal/plugin-platform-common';
import { useAiLanguage } from './language';
import { formLink } from './DraftWorkspaceV302';
import type { RequestDraft, SubmissionReceipt } from './types';

const SECRET_ENTERED = '__secret_entered__';
type Values = Parameters<WorkflowProps['onCreate']>[0];
type Props = {
  draft: RequestDraft;
  sessionId: string;
  mode: 'edit' | 'submit';
  onDraft: (draft: RequestDraft) => void;
  onClose: () => void;
  onSubmitted: (receipt: SubmissionReceipt) => void;
  /** True while a save or submit is in flight: nothing may leave the form. */
  onBusy?: (busy: boolean) => void;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isSet = (v: unknown) =>
  v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);

/** The draft's dotted paths, nested as the form holds them. */
export function nest(flat: Record<string, unknown>): Values {
  const out: Values = {};
  for (const [path, value] of Object.entries(flat)) {
    if (value === SECRET_ENTERED) continue; // a secret is typed again
    const keys = path.split('.');
    const last = keys.pop()!;
    let at = out as Record<string, unknown>;
    for (const key of keys) {
      if (!isObject(at[key])) at[key] = {};
      at = at[key] as Record<string, unknown>;
    }
    at[last] = value;
  }
  return out;
}

type Json = Record<string, unknown>;
const MAX_DEPTH = 40;
/** Thrown when what may be a secret can't be told apart: nothing is sent. */
class Unsafe extends Error {}
// Keys that name the data one level down; every other key (oneOf, allOf,
// dependencies, if/then/else, items) describes the same place in the data,
// as the backend's own walk reads it (fields/standard.ts).
const NAMED = new Set([
  'properties',
  'patternProperties',
  'additionalProperties',
]);

/** Every schema node that describes one place in the data. */
function level(schemas: unknown[]): Json[] {
  const out: Json[] = [];
  const add = (n: unknown, depth: number) => {
    if (depth > MAX_DEPTH) throw new Unsafe();
    if (Array.isArray(n)) n.forEach(x => add(x, depth + 1));
    if (!isObject(n)) return;
    out.push(n);
    for (const [k, v] of Object.entries(n))
      if (!NAMED.has(k)) add(v, depth + 1);
  };
  schemas.forEach(s => add(s, 0));
  return out;
}

/** The schemas for `key` under these nodes; pattern and extra ones too. */
const childOf = (nodes: Json[], key: string) =>
  nodes.flatMap(n => [
    isObject(n.properties) ? n.properties[key] : undefined,
    n.additionalProperties,
    ...Object.values(isObject(n.patternProperties) ? n.patternProperties : {}),
  ]);

/**
 * What `/draft/sync` may see: the form's data with every secret and file
 * taken out at any depth, lists included, by the rule the backend uses. Where
 * a field (not a list item) held one, its dotted path gets the marker.
 * `forced` are the draft's own secret and file fields.
 */
export function forSync(
  values: Values,
  schemas: unknown[],
  forced: string[],
): Values {
  // ponytail: a `$ref` would hide where a secret lives; refuse rather than guess.
  if (JSON.stringify(schemas).includes('"$ref"')) throw new Unsafe();
  const always = new Set(forced);
  const markers: string[] = [];
  const walk = (
    v: unknown,
    nodes: Json[],
    path: string,
    inList: boolean,
    depth: number,
  ): unknown => {
    if (depth > MAX_DEPTH) throw new Unsafe();
    if (Array.isArray(v))
      return v.map(item => walk(item, nodes, path, true, depth + 1));
    if (!isObject(v)) return v;
    const out: Json = {};
    for (const [key, child] of Object.entries(v)) {
      const at = path ? `${path}.${key}` : key;
      const below = level(childOf(nodes, key));
      if (
        always.has(at) ||
        sensitiveField(at, {}) ||
        below.some(n => hiddenKind(at, n))
      ) {
        if (!inList && isSet(child)) markers.push(at);
        continue;
      }
      out[key] = walk(child, below, at, inList, depth + 1);
    }
    return out;
  };
  const out = walk(values, level(schemas), '', false, 0) as Values;
  for (const at of markers) out[at] = SECRET_ENTERED;
  return out;
}

/** The alpha API may change under us: any failure falls back to the page. */
class Fallback extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Edit mode has no review: reaching the end saves to the draft. */
function SaveStep({
  handleCreate,
  handleBack,
  disableButtons,
}: ReviewStepProps) {
  const { copy } = useAiLanguage();
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    handleCreate();
  }, [handleCreate]);
  return (
    <div className="pa302-actions">
      <button
        type="button"
        className="pa302-button pa302-secondary"
        onClick={handleBack}
      >
        {copy('Back', 'חזרה')}
      </button>
      <button
        type="button"
        className="pa302-button pa302-primary"
        disabled={disableButtons}
        onClick={handleCreate}
      >
        {copy('Save to draft', 'שמירה בטיוטה')}
      </button>
    </div>
  );
}

function Form({
  draft,
  sessionId,
  mode,
  onDraft,
  onClose,
  onSubmitted,
  onFail,
  setBusy,
}: Props & { onFail: () => void; setBusy: (busy: boolean) => void }) {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const api = useApi(fetchApiRef);
  const scaffolderApi = useApi(scaffolderApiRef);
  const formFieldsApi = useApi(formFieldsApiRef);
  // Lives only in this component's context, never in a persisted state.
  const { secrets } = useTemplateSecrets();
  const [extensions, setExtensions] = useState<FieldExtensionOptions[]>();
  const [initialState] = useState(() => nest(draft.values));
  const [error, setError] = useState('');
  const [reasons, setReasons] = useState<string[]>([]);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    formFieldsApi.loadFormFields().then(
      // Loaded as internal field options, as the template page passes them.
      fields => live && setExtensions(fields as never),
      () => live && onFail(),
    );
    return () => {
      live = false;
    };
  }, [formFieldsApi, onFail]);

  const post = async (path: string, body: object) => {
    const base = await discovery.getBaseUrl('ai-chat');
    const r = await api.fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  };

  const onCreate = async (values: Values) => {
    if (busy.current) return;
    busy.current = true;
    setBusy(true);
    setError('');
    setReasons([]);
    const language = copy('en', 'he');
    try {
      // Fails closed: without the schema nothing is synced.
      const { steps } = await scaffolderApi.getTemplateParameterSchema(
        draft.templateRef,
      );
      const formData = forSync(
        values,
        steps.map(step => step.schema),
        draft.fields
          .filter(f => f.kind === 'secret' || f.kind === 'file')
          .map(f => f.path),
      );
      const synced = await post('/draft/sync', {
        sessionId,
        formData,
        language,
      });
      onDraft(synced.draft);
      if (mode === 'edit') {
        onClose();
        return;
      }
      // Nothing may touch the draft between prepare and record: a sync
      // clears the challenge.
      const prep = await post('/draft/browser-submit/prepare', {
        sessionId,
        language,
      });
      if (prep.ok !== true || typeof prep.challenge !== 'string') {
        const refused: RequestDraft | undefined = prep.draft;
        if (refused) onDraft(refused);
        setReasons(
          (refused?.fields ?? [])
            .filter(
              f =>
                !['filled', 'optional'].includes(f.state) &&
                f.kind !== 'secret' &&
                f.kind !== 'file',
            )
            .map(f => `${f.title}: ${f.reason ?? f.state}`),
        );
        setError(
          copy(
            'The server did not accept the draft yet. Fix these fields and try again.',
            'השרת עדיין לא אישר את הטיוטה. יש לתקן את השדות האלה ולנסות שוב.',
          ),
        );
        return;
      }
      const { taskId } = await scaffolderApi.scaffold({
        templateRef: draft.templateRef,
        values,
        secrets,
      });
      const receipt = {
        taskId,
        templateRef: draft.templateRef,
        submittedAt: new Date().toISOString(),
      };
      // The task exists either way: an unrecorded one is still shown (and
      // kept by the page), so the draft isn't sent twice.
      const recorded = await post('/draft/browser-submit/record', {
        sessionId,
        challenge: prep.challenge,
        taskId,
      }).then(
        () => true,
        () => false,
      );
      onSubmitted(recorded ? receipt : { ...receipt, unrecorded: true });
      window.dispatchEvent(new Event('pluto:platform-data-changed'));
    } catch (e) {
      if (e instanceof Unsafe) {
        onFail();
        return;
      }
      setError(
        mode === 'edit'
          ? copy(
              'Could not save the form to the draft. Try again.',
              'לא ניתן לשמור את הטופס בטיוטה. נסו שוב.',
            )
          : copy(
              'The request was not submitted. Try again.',
              'הבקשה לא הוגשה. נסו שוב.',
            ),
      );
    } finally {
      busy.current = false;
      setBusy(false);
    }
  };

  const [, namespace, templateName] =
    /^template:([^/]+)\/(.+)$/i.exec(draft.templateRef) ?? [];
  if (!namespace) throw new Error('Unexpected template reference');
  return (
    <>
      {error && (
        <div role="alert" className="pa302-alert">
          {error}
          {reasons.length > 0 && (
            <ul>
              {reasons.map((r, i) => (
                <li key={i}>
                  <bdi>{r}</bdi>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!extensions ? (
        <p role="status">{copy('Loading the form…', 'טוען את הטופס…')}</p>
      ) : (
        <Workflow
          namespace={namespace}
          templateName={templateName}
          initialState={initialState}
          extensions={extensions}
          onCreate={onCreate}
          onError={() => {
            throw new Error('Template unavailable');
          }}
          components={
            mode === 'edit'
              ? {
                  ReviewStepComponent: SaveStep,
                  reviewButtonText: copy('Save to draft', 'שמירה בטיוטה'),
                }
              : undefined
          }
        />
      )}
    </>
  );
}

/**
 * The template's real form, inside the draft. Secrets typed here go only to
 * the Scaffolder from this browser; ai-chat-backend sees a marker.
 */
export function DraftFullForm(props: Props) {
  const { copy } = useAiLanguage();
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const [busy, setBusyState] = useState(false);
  const { onBusy } = props;
  const setBusy = useCallback(
    (b: boolean) => {
      setBusyState(b);
      onBusy?.(b);
    },
    [onBusy],
  );
  const fallback = (
    <p className="pa302-alert">
      {copy('The form could not open here.', 'לא ניתן לפתוח כאן את הטופס.') +
        ' '}
      <a href={formLink(props.draft.templateRef)}>
        {copy('Open on the template page', 'פתיחה בדף התבנית')}
      </a>
    </p>
  );
  return (
    <section className="pa302-full-form">
      <div className="pa302-actions">
        <button
          type="button"
          className="pa302-button pa302-link"
          disabled={busy}
          onClick={props.onClose}
        >
          {copy('Back to the checklist', 'חזרה לרשימה')}
        </button>
      </div>
      {failed ? (
        fallback
      ) : (
        <Fallback fallback={fallback}>
          <Suspense
            fallback={
              <p role="status">{copy('Loading the form…', 'טוען את הטופס…')}</p>
            }
          >
            <SecretsContextProvider>
              <Form {...props} onFail={onFail} setBusy={setBusy} />
            </SecretsContextProvider>
          </Suspense>
        </Fallback>
      )}
    </section>
  );
}
