import fs from 'fs';
import path from 'path';

const dir = path.resolve(__dirname, '../../../../deploy/dev/config-api');

/** config-api's canonical seed data, as `mongoexport --jsonArray` output. */
export const seedEnterprise: unknown = JSON.parse(
  fs.readFileSync(path.join(dir, 'enterprise_configuration.json'), 'utf8'),
);
export const seedNaming: unknown = JSON.parse(
  fs.readFileSync(path.join(dir, 'naming_conventions.json'), 'utf8'),
);
