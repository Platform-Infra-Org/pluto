export interface ChoiceOption {
  label: string;
  value: string;
}

/**
 * Normalize an API response into choice options.
 * - a JSON list `["a","b"]` -> options where label == value
 * - a JSON map `{ "Alias A": "v1" }` -> options where label = key (alias), value = the value
 */
export function toChoiceOptions(data: unknown): ChoiceOption[] {
  if (Array.isArray(data)) {
    return data.map(v => ({ label: String(v), value: String(v) }));
  }
  if (data && typeof data === 'object') {
    return Object.entries(data as Record<string, unknown>).map(([k, v]) => ({
      label: k,
      value: String(v),
    }));
  }
  return [];
}
