/**
 * Which template fields hold a secret or a file. One rule for the assistant's
 * backend (what it may store) and its embedded form (what it may send), so
 * the two cannot drift apart.
 */

/** `ui:field`s that keep the value out of form data, leaving only a mask. */
export const SECRET_FIELDS: ReadonlySet<string> = new Set([
  'PlatformSecret',
  'SecretInput',
  'Secret',
]);

const SENSITIVE_NAME =
  /password|passwd|secret|token|credential|api[_-]?key|private[_-]?key|authorization/i;

/** A secret by its dotted path's name or by its declaration. */
export function sensitiveField(
  path: string,
  raw: Record<string, unknown>,
): boolean {
  return (
    SENSITIVE_NAME.test(path) ||
    raw['x-ai-sensitive'] === true ||
    raw.writeOnly === true ||
    raw['ui:field'] === 'PlatformSecret' ||
    raw['ui:widget'] === 'password' ||
    raw.format === 'password'
  );
}

/** A file control: its value is an upload, never something to chat about. */
export function fileField(raw: Record<string, unknown>): boolean {
  return (
    raw['ui:field'] === 'PlatformFile' ||
    raw['ui:widget'] === 'file' ||
    raw.format === 'data-url'
  );
}

/** One schema node at `path`: a file, a secret, or neither. */
export function hiddenKind(
  path: string,
  raw: Record<string, unknown>,
): 'file' | 'secret' | undefined {
  if (fileField(raw)) return 'file';
  if (SECRET_FIELDS.has(raw['ui:field'] as string) || sensitiveField(path, raw))
    return 'secret';
  return undefined;
}

/**
 * A draft the embedded form can submit: every field is done, or is a secret
 * or file the form itself takes. Shared by the assistant's button and the
 * server check behind it.
 */
export const formCanSubmit = (
  fields: readonly { state: string; kind: string }[],
): boolean =>
  fields.every(
    f =>
      f.state === 'filled' ||
      f.state === 'optional' ||
      f.kind === 'secret' ||
      f.kind === 'file',
  );
