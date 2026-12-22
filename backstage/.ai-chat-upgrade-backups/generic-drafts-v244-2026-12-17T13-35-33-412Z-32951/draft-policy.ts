/** Catalog visibility is NOT permission to disclose data to a model.
 * Enable generic drafts only for synthetic data or an approved inference endpoint. */
export function genericDraftsEnabled(): boolean {
  return process.env.AI_CHAT_GENERIC_DRAFTS === '1';
}
export function validDraftRef(ref: unknown): ref is string {
  return typeof ref === 'string' && ref.length <= 180 && !ref.includes('..') &&
    /^template:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(ref);
}
export function draftRefAllowed(ref: unknown): ref is string {
  return validDraftRef(ref) && (genericDraftsEnabled() ||
    ref === 'template:default/demo-resource' || ref === 'template:default/coordinate-demo');
}
export function sensitiveField(path: string, raw: Record<string, unknown>): boolean {
  return /password|passwd|secret|token|credential|api[_-]?key|private[_-]?key|authorization/i.test(path) ||
    raw['x-ai-sensitive'] === true || raw.writeOnly === true || raw['ui:field'] === 'PlatformSecret' ||
    raw['ui:widget'] === 'password' || raw.format === 'password';
}
