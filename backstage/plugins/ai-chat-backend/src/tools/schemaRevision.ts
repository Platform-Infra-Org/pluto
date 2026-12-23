/** Stable schema fingerprint to detect changes between draft and final review.
 * This does not replace the authoritative Scaffolder validation.
 */
import { createHash } from 'node:crypto';

function stable(value: unknown, depth = 0): unknown {
  if (depth > 35) throw new Error('Schema nesting exceeds supported depth');
  if (Array.isArray(value)) return value.map(x => stable(x, depth + 1));
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        throw new Error('Unsafe schema key');
      result[key] = stable((value as Record<string, unknown>)[key], depth + 1);
    }
    return result;
  }
  return value;
}

export function schemaRevision(schema: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(stable(schema)))
    .digest('hex');
}
