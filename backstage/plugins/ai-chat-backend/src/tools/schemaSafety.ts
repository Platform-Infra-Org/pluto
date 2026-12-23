/** Redact credential metadata and secret defaults without hiding schema field names.
 * The field 'password' MUST still appear in `properties` so the AI can say
 * a secure UI field is required, but must never see a supplied secret.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const forbiddenKey =
  /^(?:authorization|access[_-]?token|refresh[_-]?token|token|password|secret|client[_-]?secret|api[_-]?key|credential|credentials|private[_-]?key|headers)$/i;
const sensitiveName =
  /(?:^|[_-])(?:password|passwd|secret|token|credential|api[_-]?key|private[_-]?key)(?:$|[_-])/i;
const isSensitive = (p: Json) =>
  p &&
  (p['ui:field'] === 'PlatformSecret' ||
    p['ui:widget'] === 'password' ||
    p.format === 'password' ||
    p.writeOnly === true);

export function safeSchemaForModel(schema: Json): Json {
  let seen = 0;
  function visit(
    v: Json,
    depth = 0,
    sensitive: boolean = false,
    inProperties = false,
  ): Json {
    if (++seen > 15000 || depth > 35)
      throw new Error('Schema too complex to safely disclose');
    if (Array.isArray(v)) return v.map(x => visit(x, depth + 1, sensitive));
    if (v && typeof v === 'object') {
      const protectedField = sensitive || isSensitive(v);
      const out: Record<string, Json> = {};
      for (const [key, value] of Object.entries(v)) {
        if (inProperties) {
          // Every property is a real field name, not a metadata credential key.
          out[key] = visit(
            value,
            depth + 1,
            protectedField || sensitiveName.test(key),
          );
          continue;
        }
        if (forbiddenKey.test(key)) continue;
        if (
          protectedField &&
          [
            'default',
            'const',
            'enum',
            'examples',
            'example',
            'description',
            'ui:help',
            'help',
            'pattern',
          ].includes(key)
        )
          continue;
        out[key] = visit(
          value,
          depth + 1,
          protectedField,
          key === 'properties',
        );
      }
      if (protectedField && !inProperties) out['x-ai-sensitive'] = true;
      return out;
    }
    return v;
  }
  return visit(schema);
}
