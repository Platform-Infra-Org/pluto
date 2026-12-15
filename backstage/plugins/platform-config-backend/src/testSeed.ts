import fs from 'fs';
import path from 'path';
import { resolvePackagePath } from '@backstage/backend-plugin-api';

/**
 * config-api's canonical seed, as `mongoexport --jsonArray` writes it. The
 * route and import tests assert config-api's own answers against it, so it
 * stays fixed; the dev stack imports the larger tree in deploy/dev/config-api.
 */
export const seedDir = resolvePackagePath(
  '@internal/backstage-plugin-platform-config-backend',
  'src/__fixtures__',
);

/** As `mongoexport --jsonArray` output. */
export const seedEnterprise: unknown = JSON.parse(
  fs.readFileSync(path.join(seedDir, 'enterprise_configuration.json'), 'utf8'),
);
export const seedNaming: unknown = JSON.parse(
  fs.readFileSync(path.join(seedDir, 'naming_conventions.json'), 'utf8'),
);
