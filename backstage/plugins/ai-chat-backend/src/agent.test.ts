import { modelSafeToolData } from './agent';
import { LINUX, linuxSchema } from './testDraft';

describe('modelSafeToolData', () => {
  it('describes a schema from the same field model as drafts, secrets redacted', () => {
    const { fields } = modelSafeToolData('get_template_schema', {
      templateRef: LINUX,
      ...linuxSchema(),
    }) as { fields: Record<string, unknown>[] };
    const by = (path: string) => fields.find(f => f.path === path);
    expect(by('region')).toMatchObject({
      uiField: 'DynamicSelect',
      dependsOn: ['space', 'network'],
      required: true,
    });
    expect(by('os')).toMatchObject({ enum: ['ubuntu', 'rhel'] });
    expect(by('cpu')).toMatchObject({ default: 2, minimum: 1 });
    expect(by('adminPassword')).toEqual({
      path: 'adminPassword',
      type: 'string',
      required: true,
      sensitive: true,
      requiresAdapter: true,
    });
    expect(by('console')).toMatchObject({ requiresAdapter: true });
  });
  it('knows QuotaLimits only when quotas are on', () => {
    const schema = {
      templateRef: LINUX,
      steps: [
        {
          title: 'Quota',
          schema: {
            properties: {
              limits: { type: 'object', 'ui:field': 'QuotaLimits' },
            },
          },
        },
      ],
    };
    const limits = (quotaEnabled: boolean) =>
      (
        modelSafeToolData('get_template_schema', schema, { quotaEnabled }) as {
          fields: Record<string, unknown>[];
        }
      ).fields[0];
    expect(limits(true).requiresAdapter).toBe(false);
    expect(limits(false).requiresAdapter).toBe(true);
  });
});
