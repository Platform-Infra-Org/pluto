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
    };
  };
}
