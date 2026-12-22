import { usePlutoLanguage } from '@internal/plugin-platform-ui';
import { useCallback } from 'react';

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
