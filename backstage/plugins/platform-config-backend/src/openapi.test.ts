import fs from 'fs';
import { resolvePackagePath } from '@backstage/backend-plugin-api';
import { parse } from 'yaml';
import SwaggerParser from '@apidevtools/swagger-parser';

const file = (p: string) =>
  fs.readFileSync(
    resolvePackagePath('@internal/backstage-plugin-platform-config-backend', p),
    'utf8',
  );

// The spec is hand-written (Backstage has no FastAPI-style generator), so
// this is what keeps it from drifting: every route the router serves must be
// in it, and nothing else.
describe('the OpenAPI spec in catalog-info.yaml', () => {
  const spec = parse(parse(file('catalog-info.yaml')).spec.definition);

  it('describes exactly the routes the router serves', () => {
    const served = [
      ...file('src/router.ts').matchAll(/router\.get\('([^']+)'/g),
    ].map(m => m[1]);
    expect(Object.keys(spec.paths).sort()).toEqual(served.sort());
  });

  it('is a valid OpenAPI 3 document', async () => {
    await expect(
      SwaggerParser.validate(structuredClone(spec)),
    ).resolves.toBeDefined();
  });

  it('requires all six coordinates on /config', () => {
    const params = spec.paths['/config'].get.parameters.map(
      (p: { $ref?: string }) => p.$ref?.split('/').pop(),
    );
    expect(params.sort()).toEqual(
      ['environment', 'island', 'network', 'project', 'region', 'space'].sort(),
    );
    for (const name of params) {
      expect(spec.components.parameters[name]).toMatchObject({
        in: 'query',
        required: true,
      });
    }
  });

  it('declares bearer auth for every route', () => {
    expect(spec.security).toEqual([{ bearerAuth: [] }]);
    for (const path of Object.values<any>(spec.paths)) {
      expect(path.get.responses['401']).toBeDefined();
    }
  });
});
