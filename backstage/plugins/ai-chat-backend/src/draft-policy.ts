/** Generic drafting is always available for valid refs; live user-scoped reads enforce access.
 * The configured inference endpoint must be approved to receive the supplied data. */
export function validDraftRef(ref: unknown): ref is string {
  return (
    typeof ref === 'string' &&
    ref.length <= 180 &&
    !ref.includes('..') &&
    /^template:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(ref)
  );
}
export function draftRefAllowed(ref: unknown): ref is string {
  return validDraftRef(ref);
}
// One copy of the rule, shared with the embedded form in the browser.
export { sensitiveField } from '@internal/plugin-platform-common';
