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
  // "Groups|platform-admins": filled because it was the only choice.
  onlyChoice: p => {
    const [field, label] = p.split('|');
    return {
      en: `${field}: set to the only choice, ${label}`,
      he: `${field}: נבחרה האפשרות היחידה, ${label}`,
    };
  },
  // "Machine 2|CPU cores": one item of a list still lacks a field.
  itemNeeds: p => {
    const [item, field] = p.split('|');
    return {
      en: `${item} still needs ${field}`,
      he: `ל${item} עדיין חסר ${field}`,
    };
  },
  unchecked: () => ({
    en: 'cannot be checked here, use the form',
    he: 'אי אפשר לבדוק את הערך כאן, יש להשתמש בטופס',
  }),
  unavailable: () => ({
    en: 'choices unavailable right now',
    he: 'האפשרויות אינן זמינות כרגע',
  }),
  noGroups: () => ({
    en: "you aren't a member of any group",
    he: 'אינך חבר באף קבוצה',
  }),
  fullRef: p => ({
    en: `write the full reference: ${p}`,
    he: `יש לכתוב את ההפניה המלאה: ${p}`,
  }),
  tag: () => ({
    en: 'each tag must be lowercase letters, digits, :+# and single hyphens, up to 63 characters',
    he: 'כל תגית: אותיות לטיניות קטנות, ספרות, :+# ומקפים בודדים, עד 63 תווים',
  }),
  entityName: () => ({
    en: 'must start and end with a letter or digit, use only letters, digits, - _ . and be at most 63 characters',
    he: 'השם חייב להתחיל ולהסתיים באות לטינית או בספרה, להכיל רק אותיות, ספרות ו-_ . - ולא לעבור 63 תווים',
  }),
  repoUrl: () => ({
    en: 'is not a repository location like host?owner=…&repo=…',
    he: 'זה לא מיקום מאגר בתבנית host?owner=…&repo=…',
  }),
  hostAllowed: p => ({
    en: `host must be one of: ${p}`,
    he: `ה-host חייב להיות אחד מאלה: ${p}`,
  }),
  ownerAllowed: p => ({
    en: `owner must be one of: ${p}`,
    he: `ה-owner חייב להיות אחד מאלה: ${p}`,
  }),
  organizationAllowed: p => ({
    en: `organization must be one of: ${p}`,
    he: `ה-organization חייב להיות אחד מאלה: ${p}`,
  }),
  projectAllowed: p => ({
    en: `project must be one of: ${p}`,
    he: `ה-project חייב להיות אחד מאלה: ${p}`,
  }),
  repoAllowed: p => ({
    en: `repo must be one of: ${p}`,
    he: `ה-repo חייב להיות אחד מאלה: ${p}`,
  }),
  hidden: p => ({
    en: `remove the hidden values: ${p}`,
    he: `יש להסיר את הערכים המוסתרים: ${p}`,
  }),
  waiting: p => ({ en: `choose ${p} first`, he: `יש לבחור קודם: ${p}` }),
  useForm: () => ({
    en: 'fill this in the form',
    he: 'יש למלא את השדה בטופס',
  }),
  tooLarge: () => ({
    en: 'is too large to save (16 KB at most)',
    he: 'הערך גדול מדי לשמירה (עד 16KB)',
  }),
  removed: p => ({
    en: `${p} was dropped: the template no longer has this field`,
    he: `הערך של ${p} הוסר: השדה כבר לא קיים בתבנית`,
  }),
  inactive: p => ({
    en: `${p} was dropped: it doesn't apply to the current choices`,
    he: `הערך של ${p} הוסר: השדה לא רלוונטי לבחירות הנוכחיות`,
  }),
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
