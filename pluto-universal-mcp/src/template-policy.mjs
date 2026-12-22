/** Live Catalog policy: syntax validation is not authorization. */
const TEMPLATE_REF = /^template:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;
export function canonicalTemplateRef(value) {
  if (typeof value !== 'string' || value.length > 190) throw new Error('Invalid template reference');
  const ref = value.trim().toLowerCase();
  if (!TEMPLATE_REF.test(ref) || ref.includes('..')) throw new Error('Invalid template reference');
  return ref;
}
export function createTemplatePolicy() {
  return Object.freeze({
    dataMode: 'catalog',
    assert: canonicalTemplateRef,
    discover(client, options) { return client.listTemplates(options); },
  });
}
