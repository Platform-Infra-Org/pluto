import type { RequestDraft } from './types';

/** What a stored draft holds in place of a secret or file. */
const SECRET_ENTERED = '__secret_entered__';
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** The draft is keyed by dotted path; the form nests. Secrets are typed there. */
export function nested(
  values: Record<string, unknown>,
): Record<string, unknown> {
  const formData: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(values)) {
    if (value === SECRET_ENTERED) continue; // typed in the form
    const keys = path.split('.');
    const last = keys.pop()!;
    let at = formData;
    for (const key of keys) {
      if (!isObject(at[key])) at[key] = {};
      at = at[key] as Record<string, unknown>;
    }
    at[last] = value;
  }
  return formData;
}

/** Pluto's own creation page for the draft's template, with its values filled in. */
export function createFormPath(
  draft: Pick<RequestDraft, 'templateRef' | 'values'>,
): string {
  const ref = draft.templateRef;
  if (!/^template:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref) || ref.includes('..'))
    return '/create';
  const formData = nested(draft.values);
  const query = new URLSearchParams({ formData: JSON.stringify(formData) });
  return `/create/templates/${ref.slice('template:'.length)}?${query}`;
}

/** A full navigation on purpose: the form reads formData only when it mounts. */
export const openCreateForm = (draft: RequestDraft) =>
  window.location.assign(createFormPath(draft));
