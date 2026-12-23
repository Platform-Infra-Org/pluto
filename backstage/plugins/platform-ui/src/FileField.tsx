import { useEffect, useRef, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';
import { InlineError } from './components';
import { usePlutoLanguage } from './language';

interface UiOptions {
  /** Forwarded to the input's accept attribute, e.g. `.yaml,.json`. */
  accept?: string;
}

interface Presigned {
  url: string;
  key: string;
  bucket: string;
  expiresIn: number;
  contentType: string;
}

/**
 * Scaffolder field that puts a local file in S3 and stores its path.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function FileFieldComponent(props: any) {
  const {
    formData,
    onChange,
    uiSchema,
    schema,
    idSchema,
    required,
    disabled,
    readonly,
    rawErrors,
  } = props;
  const opts = (uiSchema?.['ui:options'] ?? {}) as UiOptions;
  const fetchApi = useApi(fetchApiRef);
  const discovery = useApi(discoveryApiRef);
  const { t } = usePlutoLanguage();

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [name, setName] = useState<string>();
  const [uploadingName, setUploadingName] = useState<string>();
  const aborter = useRef<AbortController>();
  const inputRef = useRef<HTMLInputElement>(null);

  const id = idSchema?.$id ?? 'platform-file';
  const isLocked = Boolean(disabled || readonly);

  useEffect(() => {
    return () => {
      aborter.current?.abort();
    };
  }, []);

  const resetInput = () => {
    if (inputRef.current) inputRef.current.value = '';
  };

  const upload = async (file: File) => {
    const controller = new AbortController();
    aborter.current?.abort();
    aborter.current = controller;
    setBusy(true);
    setErr(undefined);
    setUploadingName(file.name);
    try {
      const base = await discovery.getBaseUrl('platform-requests');
      const presignRes = await fetchApi.fetch(`${base}/uploads/presign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          size: file.size,
          contentType: file.type || 'application/octet-stream',
        }),
        signal: controller.signal,
      });
      if (!presignRes.ok) {
        throw new Error((await presignRes.text()) || `${presignRes.status}`);
      }
      const signed = (await presignRes.json()) as Presigned;

      const put = await fetch(signed.url, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': signed.contentType,
        },
        signal: controller.signal,
      });
      if (!put.ok) throw new Error(`${put.status} ${put.statusText}`.trim());

      if (aborter.current !== controller) return;
      setName(file.name);
      onChange(`s3://${signed.bucket}/${signed.key}`);
    } catch (e) {
      if (aborter.current !== controller) return;
      resetInput();
      if ((e as { name?: string })?.name === 'AbortError') return;
      setErr(
        t('Upload failed: {error}', {
          error: String((e as Error)?.message ?? e),
        }),
      );
      setName(undefined);
      onChange(undefined);
    } finally {
      if (aborter.current === controller) {
        setBusy(false);
        setUploadingName(undefined);
      }
    }
  };

  const hasRawErrors = Array.isArray(rawErrors) && rawErrors.length > 0;
  const isInvalid = Boolean(err) || hasRawErrors;
  const descId = schema?.description ? `${id}-description` : undefined;
  const errorSuffix = err ? '-error' : '__error';
  const errId = isInvalid ? `${id}${errorSuffix}` : undefined;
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
      <div className={`sc-file-box ${isInvalid ? 'is-invalid' : ''}`.trim()}>
        {/* Native file input stays the single focusable control labeled by
            htmlFor={id}; .sc-file-box:focus-within paints the Pluto focus ring,
            and the visual label trigger below opens the picker without adding a
            duplicate Tab stop. */}
        <input
          ref={inputRef}
          id={id}
          className="sc-file-native"
          type="file"
          accept={opts.accept}
          disabled={busy || isLocked}
          aria-invalid={isInvalid ? true : undefined}
          aria-describedby={describedBy}
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) upload(file);
          }}
        />
        <label
          htmlFor={id}
          className={`sc-btn sc-btn-outline sc-btn-sm ${
            busy || isLocked ? 'sc-file-trigger-disabled' : ''
          }`.trim()}
          aria-hidden="true"
        >
          {formData ? t('Replace file') : t('Choose file')}
        </label>
        {busy && (
          <>
            <span className="sc-file-meta sc-muted">
              {t('Uploading {name}…', { name: uploadingName ?? '' })}
            </span>
            <button
              type="button"
              className="sc-btn sc-btn-outline sc-btn-sm"
              onClick={() => {
                aborter.current?.abort();
                resetInput();
                setBusy(false);
                setUploadingName(undefined);
              }}
            >
              {t('Cancel upload')}
            </button>
          </>
        )}
        {!busy && formData && (
          <>
            <span className="sc-file-meta">
              <bdi dir="ltr">{name ?? t('Uploaded')}</bdi> —{' '}
              <bdi dir="ltr" translate="no" className="sc-muted">
                {String(formData)}
              </bdi>
            </span>
            <button
              type="button"
              className="sc-btn sc-btn-outline sc-btn-sm"
              disabled={isLocked}
              onClick={() => {
                setName(undefined);
                setErr(undefined);
                resetInput();
                onChange(undefined);
              }}
            >
              {t('Clear')}
            </button>
          </>
        )}
      </div>
      {err && <InlineError id={`${id}-error`}>{err}</InlineError>}
      {schema?.description && (
        <div id={descId} className="sc-field-hint" dir="auto">
          {schema.description}
        </div>
      )}
    </div>
  );
}

export const fileFormField = FormFieldBlueprint.make({
  name: 'platform-file',
  params: {
    field: async () =>
      createFormField({ name: 'PlatformFile', component: FileFieldComponent }),
  },
});
