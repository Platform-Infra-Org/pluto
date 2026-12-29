import {
  Component,
  useCallback,
  useEffect,
  useMemo,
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
  SecretsContextProvider,
  type FieldExtensionOptions,
  type ReviewStepProps,
} from '@backstage/plugin-scaffolder-react';
import {
  formFieldsApiRef,
  Stepper,
} from '@backstage/plugin-scaffolder-react/alpha';
import { nested } from './createForm';
import { flatTemplates } from './flatTemplates';
import { useAiLanguage } from './language';
import type { DraftFieldView, RequestDraft } from './types';

type StepperProps = Parameters<typeof Stepper>[0];
type Values = Parameters<StepperProps['onCreate']>[0];
type Schema = StepperProps['manifest']['steps'][number]['schema'];

const at = (values: unknown, path: string) =>
  path
    .split('.')
    .reduce<any>((o, key) => (o === undefined ? o : o?.[key]), values);
const WATCH = 'ai_chat_watch';

/** A template or custom field may throw while rendering: say so, keep the chat. */
class Guard extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }
  state = { failed: false };
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The form passed its own checks: save at once instead of a review page. */
function SaveStep({ handleCreate }: ReviewStepProps) {
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    handleCreate();
  }, [handleCreate]);
  return null;
}

/**
 * One field of the draft as the template's real form renders it: lists of
 * objects at any depth, conditions, defaults, custom fields. Leaving it saves
 * what is there, finished or not, so the assistant and the full form see it.
 */
export function RealFieldForm({
  field,
  draft,
  sessionId,
  disabled,
  onDraft,
  onDone,
  onOpenForm,
}: {
  field: DraftFieldView;
  draft: RequestDraft;
  sessionId: string;
  disabled?: boolean;
  onDraft: (draft: RequestDraft) => void;
  /** Saved and complete. */
  onDone: () => void;
  onOpenForm: (path?: string, draft?: RequestDraft) => void;
}) {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const api = useApi(fetchApiRef);
  const formFields = useApi(formFieldsApiRef);
  const [extensions, setExtensions] = useState<FieldExtensionOptions[]>();
  const [schema, setSchema] = useState<Schema>();
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const { path } = field;
  // What the server holds, and what is typed: a change made elsewhere (the
  // assistant) reopens the form on the new value.
  const [start, setStart] = useState({ values: draft.values, round: 0 });
  const stored = JSON.stringify(draft.values[path]);
  const known = useRef(stored);
  const typed = useRef<unknown>(draft.values[path]);
  const sent = useRef(stored);
  const saving = useRef<Promise<RequestDraft | undefined>>(
    Promise.resolve(undefined),
  );
  const reopen = useCallback(
    (values: RequestDraft['values']) => {
      typed.current = values[path];
      sent.current = JSON.stringify(values[path]);
      known.current = sent.current;
      saving.current = Promise.resolve(undefined);
      setStart(s => ({ values, round: s.round + 1 }));
    },
    [path],
  );
  useEffect(() => {
    if (stored !== known.current) reopen(draft.values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, reopen]);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const base = await discovery.getBaseUrl('ai-chat');
        const query = new URLSearchParams({ sessionId, field: path });
        const [response, fields] = await Promise.all([
          api.fetch(`${base}/draft/field?${query}`),
          formFields.loadFormFields(),
        ]);
        if (!response.ok) throw new Error(String(response.status));
        const page = (await response.json()).schema;
        if (!live) return;
        setSchema(page);
        // Internal field options, as the template page passes them.
        setExtensions(fields as never);
      } catch {
        if (live) setFailed(true);
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [api, discovery, formFields, path, sessionId]);

  /** One save at a time, each with what is typed when it starts. */
  const save = () => {
    saving.current = saving.current
      .catch(() => undefined)
      .then(async before => {
        const value = typed.current;
        const now = JSON.stringify(value);
        if (now === sent.current) return before;
        const base = await discovery.getBaseUrl('ai-chat');
        const response = await api.fetch(`${base}/draft/edit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            fromControl: true,
            values: value === undefined ? {} : { [path]: value },
            ...(value === undefined ? { clearFields: [path] } : {}),
            language: copy('en', 'he'),
          }),
        });
        if (!response.ok) throw new Error(String(response.status));
        const next: RequestDraft = (await response.json()).draft;
        sent.current = now;
        // Our own save must not reopen the form under the user's hands.
        known.current = JSON.stringify(next.values[path]);
        onDraft(next);
        return next;
      });
    return saving.current;
  };
  const notSaved = () =>
    setError(copy('Could not save. Try again.', 'השמירה נכשלה. נסו שוב.'));

  const watched = useMemo(() => {
    const Watch = ({ formContext }: any) => {
      const data = formContext?.formData;
      useEffect(() => {
        typed.current = at(data, path);
      }, [data]);
      return null;
    };
    return [
      ...(extensions ?? []),
      { name: WATCH, component: Watch } as FieldExtensionOptions,
    ];
  }, [extensions, path]);
  const manifest = useMemo(
    () =>
      schema && {
        title: field.title,
        steps: [
          {
            title: field.title,
            schema: {
              ...schema,
              properties: {
                ...(schema.properties as object),
                [WATCH]: {
                  type: 'null',
                  'ui:field': WATCH,
                  'ui:widget': 'hidden',
                },
              },
            } as Schema,
          },
        ],
      },
    [schema, field.title],
  );

  const create = async (values: Values) => {
    typed.current = at(values, path);
    setError('');
    try {
      const next = (await save()) ?? draft;
      const view = next.fields.find(f => f.path === path);
      if (!view || view.state === 'filled' || view.state === 'optional') {
        onDone();
        return;
      }
      reopen(next.values);
      setError(view.reason ?? copy('Not complete yet.', 'עדיין לא הושלם.'));
    } catch {
      reopen({ ...draft.values, [path]: typed.current });
      notSaved();
    }
  };

  const toForm = async () => {
    try {
      onOpenForm(path, (await save()) ?? undefined);
    } catch {
      notSaved();
    }
  };
  const fullForm = (
    <div className="platform-ai-guide-actions">
      <button type="button" disabled={disabled} onClick={toForm}>
        {copy('Continue in the full form', 'המשך בטופס המלא')}
      </button>
    </div>
  );
  const unavailable = (
    <p>
      {copy(
        'This field can only be filled in the full form.',
        'את השדה הזה אפשר למלא רק בטופס המלא.',
      )}
    </p>
  );
  if (failed)
    return (
      <>
        {unavailable}
        {fullForm}
      </>
    );
  return (
    <section
      // The creation page's look for the same form.
      className="platform-ai-real-form sc-route-create"
      aria-label={field.title}
      onBlur={e => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        // Not a menu of this form, drawn elsewhere on the page.
        if (!e.currentTarget.contains(e.target as Node)) return;
        save().catch(notSaved);
      }}
    >
      {error && <p role="alert">{error}</p>}
      {!manifest || !extensions ? (
        <p role="status">{copy('Loading the form…', 'טוען את הטופס…')}</p>
      ) : (
        <Guard fallback={unavailable}>
          <SecretsContextProvider>
            <Stepper
              key={start.round}
              manifest={manifest}
              extensions={watched}
              initialState={nested(start.values) as Values}
              onCreate={create}
              formProps={
                {
                  // A duplicate button on every list item.
                  uiSchema: { 'ui:globalOptions': { copyable: true } },
                  // Not in the Stepper's type; it hands them to the form.
                  templates: flatTemplates,
                } as StepperProps['formProps']
              }
              components={{
                ReviewStepComponent: SaveStep,
                reviewButtonText: copy('Save', 'שמירה'),
              }}
            />
          </SecretsContextProvider>
        </Guard>
      )}
      {fullForm}
    </section>
  );
}
