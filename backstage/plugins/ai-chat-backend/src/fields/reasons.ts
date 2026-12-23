/** Why a value was refused, in the user's language. Identifiers stay English. */
import type { Language } from './types';

type Text = (p: string) => Record<Language, string>;

const REASONS = {
  type: p => ({ en: `must be of type ${p}`, he: `הערך צריך להיות מסוג ${p}` }),
  enum: () => ({
    en: 'is not one of the allowed choices',
    he: 'הערך אינו אחת האפשרויות המותרות',
  }),
  pattern: p => ({
    en: `does not match the required pattern ${p}`,
    he: `הערך לא תואם לתבנית הנדרשת ${p}`,
  }),
  minimum: p => ({ en: `must be at least ${p}`, he: `הערך המינימלי הוא ${p}` }),
  maximum: p => ({ en: `must be at most ${p}`, he: `הערך המרבי הוא ${p}` }),
  minLength: p => ({
    en: `needs at least ${p} characters`,
    he: `אורך מינימלי בתווים: ${p}`,
  }),
  maxLength: p => ({
    en: `allows at most ${p} characters`,
    he: `אורך מרבי בתווים: ${p}`,
  }),
  minItems: p => ({
    en: `choose at least ${p}`,
    he: `יש לבחור לפחות ${p}`,
  }),
  maxItems: p => ({ en: `choose at most ${p}`, he: `אפשר לבחור עד ${p}` }),
  uniqueItems: () => ({
    en: 'must not repeat a value',
    he: 'אסור לחזור על אותו ערך',
  }),
  invalid: () => ({ en: 'is not a valid value', he: 'הערך אינו תקין' }),
  unchecked: () => ({
    en: 'cannot be checked here, use the form',
    he: 'אי אפשר לבדוק את הערך כאן, יש להשתמש בטופס',
  }),
  unavailable: () => ({
    en: 'choices unavailable right now',
    he: 'האפשרויות אינן זמינות כרגע',
  }),
  waiting: p => ({ en: `choose ${p} first`, he: `יש לבחור קודם: ${p}` }),
} satisfies Record<string, Text>;

export type ReasonKey = keyof typeof REASONS;

export function reason(
  language: Language,
  key: string,
  param: unknown = '',
): string {
  const text: Text = REASONS[key as ReasonKey] ?? REASONS.invalid;
  return text(String(param))[language];
}
