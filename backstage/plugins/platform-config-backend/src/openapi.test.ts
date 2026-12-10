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
    const served = ['src/router.ts', 'src/quotaRouter.ts'].flatMap(f => [
      ...file(f).matchAll(/router\.(get|put)\('([^']+)'/g),
    ]);
    const routes = served.map(([, method, path]) => `${method} ${path}`);
    const documented = Object.entries<object>(spec.paths).flatMap(
      ([path, ops]) => Object.keys(ops).map(method => `${method} ${path}`),
    );
    expect(documented.sort()).toEqual(routes.sort());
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
    for (const ops of Object.values<any>(spec.paths)) {
      for (const op of Object.values<any>(ops)) {
        expect(op.responses['401']).toBeDefined();
      }
    }
  });
});
