/** The lines the chat shows while it works, and its stream errors. */
import type { Language } from './fields/types';

export const PROGRESS = {
  identity: { en: 'Your identity is verified', he: 'זהות המשתמש אומתה' },
  checking: {
    en: 'Checking the request and the evidence available in Pluto…',
    he: 'בודק את הבקשה והראיות הזמינות ב־Pluto…',
  },
  reading: { en: 'Checking information in Pluto…', he: 'בודק מידע ב־Pluto…' },
  model: {
    en: 'The model is working on the answer…',
    he: 'המודל מעבד את התשובה…',
  },
  done: {
    en: 'Check finished; showing the answer and sources',
    he: 'הבדיקה הסתיימה; מציג תשובה ומקורות',
  },
  processing: { en: 'Processing your question…', he: 'מעבד את השאלה…' },
  chatError: {
    en: 'The chat is unavailable right now',
    he: 'הצ’אט לא זמין כרגע',
  },
  credentials: {
    en: 'Passwords, keys and tokens are not accepted in chat, and this message was not sent. Enter secrets only in the form.',
    he: 'סיסמאות, מפתחות וטוקנים לא מתקבלים בצ׳אט, וההודעה הזאת לא נשלחה. יש להזין סודות רק בטופס.',
  },
  diagnoseError: {
    en: 'Diagnosis is unavailable right now',
    he: 'אבחון לא זמין כרגע',
  },
} satisfies Record<string, Record<Language, string>>;

export type ProgressKey = keyof typeof PROGRESS;

export const progressText = (key: ProgressKey, language: Language): string =>
  PROGRESS[key][language];

/** The whole reply to a message outside the platform's topics. */
export const OFF_TOPIC_TEXT: Record<Language, string> = {
  en: 'I can only help with the Pluto platform and the infrastructure it provisions.',
  he: 'אפשר לעזור כאן רק בנושאי Pluto והתשתיות שהוא מקצה.',
};
