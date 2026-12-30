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

const REVIEW_KEY = 'platform-ai-review';
/** A full navigation on purpose: the form reads formData only when it mounts. */
export const openCreateForm = (draft: RequestDraft, review = false) => {
  try {
    if (review) sessionStorage.setItem(REVIEW_KEY, '1');
    else sessionStorage.removeItem(REVIEW_KEY);
  } catch {
    /* storage blocked: the form opens on its first page */
  }
  window.location.assign(createFormPath(draft));
};

/** The creation page's wizard, not a form of the chat. */
const wizardForm = () =>
  [
    ...document.querySelectorAll<HTMLFormElement>(
      '[class*="MuiStepper-root"] + div form',
    ),
  ].find(f => !f.closest('.platform-ai-widget'));

/**
 * Takes a form opened for review to its summary. Backstage's wizard always
 * starts on page 1 and has no option for another, so each page is sent on by
 * its own Next, with its own checks: one that is not valid stays open. The
 * user touching the page ends it. Returns how to stop.
 */
export function continueToReview(): () => void {
  try {
    if (!sessionStorage.getItem(REVIEW_KEY)) return () => {};
    sessionStorage.removeItem(REVIEW_KEY);
  } catch {
    return () => {};
  }
  let sent: HTMLFormElement | undefined;
  let since = Date.now();
  let timer = 0;
  const stop = () => {
    window.clearInterval(timer);
    window.removeEventListener('pointerdown', stop, true);
    window.removeEventListener('keydown', stop, true);
  };
  timer = window.setInterval(() => {
    const form = wizardForm();
    const waited = Date.now() - since;
    // No form after the last page: the summary.
    if ((!form && sent) || waited > 20_000) stop();
    else if (form && form !== sent) {
      // Live choices may still be loading; after that, show what is missing.
      if (!form.checkValidity() && waited < 8_000) return;
      sent = form;
      since = Date.now();
      form.requestSubmit();
    }
  }, 100);
  window.addEventListener('pointerdown', stop, true);
  window.addEventListener('keydown', stop, true);
  return stop;
}
