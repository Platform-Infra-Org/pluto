import { usePlutoLanguage } from '@internal/plugin-platform-ui';
import { useCallback } from 'react';

const ISO_TIME =
  /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})/g;
/** Every ISO time in a text as the user's local one, as the request pages show it. */
export const localTimes = (text: string, isHebrew: boolean) =>
  text.replace(ISO_TIME, iso =>
    new Date(iso).toLocaleString(isHebrew ? 'he-IL' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  );

/** Assistant-specific copy follows the shell's reactive language setting. */
export function useAiLanguage() {
  const language = usePlutoLanguage();
  const copy = useCallback(
    (english: string, hebrew: string) => (language.isHebrew ? hebrew : english),
    [language.isHebrew],
  );
  return {
    ...language,
    copy,
  };
}
