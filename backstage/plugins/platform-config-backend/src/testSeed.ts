import fs from 'fs';
import path from 'path';
import { resolvePackagePath } from '@backstage/backend-plugin-api';

/** The dev stack's import directory: config-api's canonical seed data. */
export const seedDir = resolvePackagePath(
  '@internal/backstage-plugin-platform-config-backend',
  '../../../deploy/dev/config-api',
);

/** As `mongoexport --jsonArray` output. */
export const seedEnterprise: unknown = JSON.parse(
  fs.readFileSync(path.join(seedDir, 'enterprise_configuration.json'), 'utf8'),
);
export const seedNaming: unknown = JSON.parse(
  fs.readFileSync(path.join(seedDir, 'naming_conventions.json'), 'utf8'),
);
