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

/**
 * What `/draft/sync` may see: the form's data with every secret and file
 * taken out, and the marker in its place when the form holds one.
 */
export function forSync(values: Values, hidden: string[]): Values {
  const out = JSON.parse(JSON.stringify(values)) as Values;
  for (const path of hidden) {
    const keys = path.split('.');
    const last = keys.pop()!;
    let at: unknown = out;
    for (const key of keys) at = isObject(at) ? at[key] : undefined;
    if (!isObject(at)) continue;
    const entered = isSet(at[last]);
    delete at[last];
    if (entered) out[path] = SECRET_ENTERED;
  }
  return out;
}

// The server's rule for a secret or file (ai-chat-backend draft-policy.ts and
// fields/standard.ts): what matches it never goes to /draft/sync.
const SECRET_FIELDS = new Set(['PlatformSecret', 'SecretInput', 'Secret']);
const SENSITIVE_NAME =
  /password|passwd|secret|token|credential|api[_-]?key|private[_-]?key|authorization/i;
const hiddenProp = (path: string, p: Record<string, unknown>) =>
  p['ui:field'] === 'PlatformFile' ||
  SECRET_FIELDS.has(p['ui:field'] as string) ||
  p['ui:widget'] === 'password' ||
  p.format === 'password' ||
  p.writeOnly === true ||
  p['x-ai-sensitive'] === true ||
  SENSITIVE_NAME.test(path);

/**
 * Every secret or file path the template declares, in any branch: the draft
 * lists only the active ones, and the form can switch a branch on.
 */
export function hiddenPaths(schemas: unknown[]): string[] {
  const out = new Set<string>();
  const walk = (node: unknown, prefix: string, depth: number) => {
    if (depth > 30) return;
    if (Array.isArray(node)) node.forEach(n => walk(n, prefix, depth + 1));
    if (!isObject(node)) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'properties' && isObject(value))
        for (const [name, prop] of Object.entries(value)) {
          const path = prefix + name;
          if (isObject(prop) && hiddenProp(path, prop)) out.add(path);
          walk(prop, `${path}.`, depth + 1);
        }
      // oneOf, allOf, dependencies, if/then/else: same level of the data.
      else walk(value, prefix, depth + 1);
    }
  };
  schemas.forEach(s => walk(s, '', 0));
  return [...out];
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
}: Props & { onFail: () => void }) {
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
    setError('');
    setReasons([]);
    const language = copy('en', 'he');
    try {
      // Fails closed: without the schema nothing is synced.
      const { steps } = await scaffolderApi.getTemplateParameterSchema(
        draft.templateRef,
      );
      const hidden = [
        ...draft.fields
          .filter(f => f.kind === 'secret' || f.kind === 'file')
          .map(f => f.path),
        ...hiddenPaths(steps.map(step => step.schema)),
      ];
      const synced = await post('/draft/sync', {
        sessionId,
        formData: forSync(values, hidden),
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
      // ponytail: a failed record still shows the receipt, so the draft
      // can't be sent twice from here; the server just won't track it.
      await post('/draft/browser-submit/record', {
        sessionId,
        challenge: prep.challenge,
        taskId,
      }).catch(() => undefined);
      onSubmitted(receipt);
      window.dispatchEvent(new Event('pluto:platform-data-changed'));
    } catch {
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
              {reasons.map(r => (
                <li key={r}>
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
              <Form {...props} onFail={onFail} />
            </SecretsContextProvider>
          </Suspense>
        </Fallback>
      )}
    </section>
  );
}
