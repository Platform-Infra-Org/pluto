import { HumanDuration } from '@backstage/types';

export interface Config {
  platform?: {
    config?: {
      /**
       * Directory holding `enterprise_configuration.json` and
       * `naming_conventions.json` (`mongoexport --jsonArray` output).
       * Imported once, on startup, only while the config tables are empty —
       * the one-time migration from config-api, and the dev stack's seed.
       */
      importDir?: string;
      /**
       * Where quota usage comes from. Unset (production) means no sync;
       * `fake` fills deterministic numbers for the dev stack.
       */
      quotaUsage?: {
        source?: 'fake';
        /** How often to sync. Default every 5 minutes. */
        frequency?: HumanDuration;
      };
    };
  };
}
