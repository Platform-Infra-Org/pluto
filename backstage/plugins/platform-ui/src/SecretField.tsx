import { useId, useState } from 'react';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';
import { useTemplateSecrets } from '@backstage/plugin-scaffolder-react';
import { InlineError } from './components';
import { usePlutoLanguage } from './language';

// Inline SVGs (feather eye / eye-off) with explicit width/height so they render
// regardless of MUI's JSS — a MUI SvgIcon collapses to 0×0 here because the
// scaffolder form's context doesn't inject the .MuiSvgIcon-root sizing class.
const EyeIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const EyeOffIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

/**
 * Scaffolder `ui:field: PlatformSecret` — like Backstage's built-in
 * `ui:field: Secret` (which the new frontend DOES ship: a masked TextField), but
 * adds a reveal (eye) toggle. Deliberately named PlatformSecret, not Secret, so
 * it doesn't collide with the built-in Secret field (which would otherwise
 * shadow it). Same security model: the typed value goes ONLY into the scaffolder
 * secrets context via `useTemplateSecrets().setSecrets`, and only a mask of `*`
 * lands in the form data — so the real value never reaches the request params,
 * the task record, Argo, Git, or logs. Reference `${{ secrets.<propertyName> }}`
 * from a `platform:request:submit` step's `secrets[].value`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function SecretFieldComponent(props: any) {
  const {
    name,
    schema,
    uiSchema,
    idSchema,
    onChange,
    required,
    disabled,
    readonly,
    rawErrors,
  } = props;
  const autoId = useId();
  const id = (idSchema?.$id as string | undefined) ?? `secret-${name ?? autoId}`;
  const { setSecrets, secrets } = useTemplateSecrets();
  const { t } = usePlutoLanguage();
  // Secret key = the property name (matches `${{ secrets.<name> }}`); overridable.
  const key = (uiSchema?.['ui:options']?.secretKey as string) || name;
  const [value, setValue] = useState<string>((secrets?.[key] as string) ?? '');
  const [shown, setShown] = useState(false);

  const handle = (v: string) => {
    setValue(v);
    // Only a mask is stored in form data; the value lives solely in the secrets
    // context (exactly what Backstage's built-in SecretInput does).
    onChange(v ? '*'.repeat(v.length) : undefined);
    setSecrets({ [key]: v });
  };

  let patternError: string | undefined;
  const uiPattern =
    typeof uiSchema?.['ui:options']?.pattern === 'string'
      ? (uiSchema['ui:options'].pattern as string)
      : undefined;
  if (value && uiPattern) {
    try {
      if (!new RegExp(uiPattern).test(value)) {
        patternError = t('Must match pattern {pattern}', {
          pattern: uiPattern,
        });
      }
    } catch {
      // Ignore malformed ui:options.pattern regexes.
    }
  }
  const hasRawErrors = Array.isArray(rawErrors) && rawErrors.length > 0;
  const placeholder =
    (uiSchema?.['ui:placeholder'] as string | undefined) ??
    schema?.title ??
    t('Secret');
  const descId = schema?.description ? `${id}-description` : undefined;
  const errorSuffix = patternError ? '-error' : '__error';
  const errId =
    patternError || hasRawErrors ? `${id}${errorSuffix}` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="sc">
      {schema?.title && (
        <label className="sc-label" htmlFor={id}>
          <bdi dir="auto">{schema.title}</bdi>
          {required && (
            <span className="sc-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          id={id}
          className="sc-input"
          dir="ltr"
          type={shown ? 'text' : 'password'}
          value={value}
          autoComplete="off"
          placeholder={placeholder}
          required={Boolean(required)}
          disabled={Boolean(disabled)}
          readOnly={Boolean(readonly)}
          aria-invalid={hasRawErrors || Boolean(patternError) ? true : undefined}
          aria-describedby={describedBy}
          onChange={e => handle(e.target.value)}
        />
        <button
          type="button"
          className="sc-secret-toggle"
          aria-label={t(shown ? 'Hide secret' : 'Show secret')}
          aria-pressed={shown}
          title={t(shown ? 'Hide' : 'Show')}
          disabled={Boolean(disabled)}
          onClick={() => setShown(s => !s)}
        >
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {patternError && <InlineError id={`${id}-error`}>{patternError}</InlineError>}
      {schema?.description && (
        <div id={descId} className="sc-field-hint" dir="auto">
          {schema.description}
        </div>
      )}
    </div>
  );
}

/** `ui:field: PlatformSecret` — add to the scaffolder fields module's extensions. */
export const secretFormField = FormFieldBlueprint.make({
  name: 'platform-secret',
  params: {
    field: async () =>
      createFormField({
        name: 'PlatformSecret',
        component: SecretFieldComponent,
      }),
  },
});
