import { describeTemplate } from './form';

const ref = 'template:default/linux-machine';
const select = (dependsOn?: string[]) => ({
  type: 'string',
  'ui:field': 'DynamicSelect',
  'ui:options': {
    proxyPath: '/demo-options/tree',
    treePath: 'coordinates',
    ...(dependsOn ? { dependsOn } : {}),
  },
});
const page = (title: string, schema: Record<string, unknown>) => ({
  title,
  schema,
});
const describePages = (steps: unknown[], values = {}) =>
  describeTemplate(ref, { title: 'Linux machine', steps }, values);
const field = (form: ReturnType<typeof describePages>, path: string) =>
  form.fields.find(f => f.path === path)!;

const metadata = page('Metadata', {
  required: ['project', 'space', 'name'],
  properties: {
    project: {
      type: 'string',
      'ui:field': 'MyGroupsPicker',
      'ui:options': { title: 'Groups' },
    },
    space: select(),
    network: select(['space']),
    region: select(['space', 'network']),
    name: { type: 'string', title: 'Name' },
  },
});

describe('describeTemplate', () => {
  it('keeps pages and each field knows its page', () => {
    const form = describePages([
      metadata,
      page('Machine', {
        properties: {
          cpu: { type: 'integer' },
          os: {
            type: 'string',
            enum: ['ubuntu', 'rhel'],
            enumNames: ['Ubuntu', 'RHEL'],
          },
          adminPassword: { type: 'string', 'ui:field': 'PlatformSecret' },
        },
      }),
    ]);
    expect(form.templateRef).toBe(ref);
    expect(form.title).toBe('Linux machine');
    expect(form.pages).toEqual([
      { index: 0, title: 'Metadata' },
      { index: 1, title: 'Machine' },
    ]);
    expect(form.fields.map(f => [f.path, f.page, f.pageTitle])).toEqual([
      ['project', 0, 'Metadata'],
      ['space', 0, 'Metadata'],
      ['network', 0, 'Metadata'],
      ['region', 0, 'Metadata'],
      ['name', 0, 'Metadata'],
      ['cpu', 1, 'Machine'],
      ['os', 1, 'Machine'],
      ['adminPassword', 1, 'Machine'],
    ]);
    expect(field(form, 'region').dependsOn).toEqual(['space', 'network']);
    expect(field(form, 'project')).toMatchObject({
      uiField: 'MyGroupsPicker',
      uiOptions: { title: 'Groups' },
      required: true,
      active: true,
    });
    expect(field(form, 'os').declarations[0].enumNames).toEqual([
      'Ubuntu',
      'RHEL',
    ]);
  });

  it('resolves a dependency on an earlier page, from inside an object too', () => {
    const form = describePages([
      metadata,
      page('Machine', {
        properties: {
          rack: select(['space']),
          disk: {
            type: 'object',
            properties: {
              space: { type: 'string' },
              zone: select(['space']),
              slot: select(['network']),
            },
          },
        },
      }),
    ]);
    expect(field(form, 'rack').dependsOn).toEqual(['space']);
    expect(field(form, 'disk.zone').dependsOn).toEqual(['disk.space']);
    expect(field(form, 'disk.slot').dependsOn).toEqual(['network']);
  });

  it('merges a name declared on two pages', () => {
    const form = describePages([
      metadata,
      page('Machine', {
        properties: { name: { type: 'string', maxLength: 20 } },
      }),
    ]);
    const names = form.fields.filter(f => f.path === 'name');
    expect(names).toHaveLength(1);
    expect(names[0]).toMatchObject({ page: 0, title: 'Name', required: true });
    expect(names[0].declarations).toHaveLength(2);
  });

  it('activates the dependencies branch that matches the value', () => {
    const backup = page('Backup', {
      properties: { useBackup: { type: 'boolean' } },
      dependencies: {
        useBackup: {
          oneOf: [
            { properties: { useBackup: { const: false } } },
            {
              properties: {
                useBackup: { const: true },
                retention: { type: 'integer' },
              },
              required: ['retention'],
            },
          ],
        },
      },
    });
    const on = describePages([backup], { useBackup: true });
    expect(field(on, 'retention')).toMatchObject({
      active: true,
      required: true,
    });
    expect(field(on, 'useBackup').declarations).toHaveLength(1);
    for (const values of [{ useBackup: false }, {}])
      expect(field(describePages([backup], values), 'retention')).toMatchObject(
        { active: false, required: false },
      );
  });

  it('selects a dependencies branch on the trigger key alone', () => {
    const form = describePages(
      [
        page('A', {
          properties: {
            os: { type: 'string' },
            size: { type: 'string', enum: ['s', 'm', 'l'] },
          },
          dependencies: {
            os: {
              oneOf: [
                {
                  properties: {
                    os: { const: 'linux' },
                    size: { enum: ['s', 'm'] },
                    disk: {},
                  },
                  required: ['disk'],
                },
              ],
            },
          },
        }),
      ],
      { os: 'linux' },
    );
    expect(field(form, 'disk')).toMatchObject({
      active: true,
      required: true,
    });
    expect(field(form, 'size').declarations).toHaveLength(2);
    expect(field(form, 'os').declarations).toHaveLength(1);
  });

  it('applies a constraint-only overlay to the children of an object', () => {
    const base = {
      properties: {
        os: { type: 'string' },
        meta: { type: 'object', properties: { owner: { type: 'string' } } },
      },
      required: ['meta'],
    };
    const overlay = {
      if: { properties: { os: { const: 'linux' } } },
      then: { properties: { meta: { required: ['owner'] } } },
    };
    for (const steps of [
      [page('A', { ...base, ...overlay })],
      [
        page('A', base),
        page('B', { properties: { meta: { required: ['owner'] } } }),
      ],
    ]) {
      const form = describePages(steps, { os: 'linux' });
      expect(form.fields.map(f => f.path)).toEqual(['os', 'meta.owner']);
      expect(field(form, 'meta.owner')).toMatchObject({
        required: true,
        page: 0,
      });
    }
  });

  it('does not skip a selector name inside a nested object', () => {
    const form = describePages(
      [
        page('A', {
          properties: { kind: { type: 'string' } },
          oneOf: [
            {
              properties: {
                kind: { const: 'db' },
                cfg: { type: 'object', properties: { kind: {}, size: {} } },
              },
            },
          ],
        }),
      ],
      { kind: 'db' },
    );
    expect(form.fields.map(f => f.path)).toEqual([
      'kind',
      'cfg.kind',
      'cfg.size',
    ]);
  });

  it('evaluates if/then/else and page-level oneOf', () => {
    const steps = [
      page('A', {
        properties: { os: { type: 'string' } },
        allOf: [
          {
            if: { properties: { os: { const: 'win' } }, required: ['os'] },
            then: { properties: { license: {} }, required: ['license'] },
            else: { properties: { shell: {} } },
          },
        ],
      }),
      page('B', {
        properties: { kind: { type: 'string' } },
        oneOf: [
          { properties: { kind: { const: 'db' }, engine: {} } },
          { properties: { kind: { enum: ['vm'] }, cpu: {} } },
        ],
      }),
    ];
    const form = describePages(steps, { os: 'win', kind: 'vm' });
    const active = Object.fromEntries(form.fields.map(f => [f.path, f.active]));
    expect(active).toEqual({
      os: true,
      license: true,
      shell: false,
      kind: true,
      engine: false,
      cpu: true,
    });
    expect(field(form, 'license').required).toBe(true);
  });

  it('marks fields it cannot evaluate instead of failing', () => {
    const form = describePages(
      [
        page('A', {
          properties: {
            size: { type: 'integer' },
            a: select(['b']),
            b: select(['a']),
            c: select(['nowhere']),
          },
          if: { properties: { size: { minimum: 5 } } },
          then: { properties: { big: {} }, required: ['big'] },
        }),
      ],
      { size: 9 },
    );
    for (const path of ['big', 'a', 'b', 'c'])
      expect(field(form, path)).toMatchObject({
        uiField: '__unevaluable__',
        active: true,
      });
    expect(field(form, 'big').required).toBe(true);
    expect(field(form, 'size').uiField).toBeUndefined();
  });

  it('flattens the coordinate-demo object, required once the object is', () => {
    const names = [
      'project',
      'space',
      'network',
      'region',
      'island',
      'environment',
    ];
    const coordinate = (required: string[]) =>
      page('Where should it live?', {
        required,
        properties: {
          metadata: {
            type: 'object',
            title: 'Coordinates',
            required: names,
            properties: Object.fromEntries(
              names.map((n, i) => [
                n,
                select(i > 1 ? names.slice(1, i) : undefined),
              ]),
            ),
          },
        },
      });
    const form = describePages([coordinate(['metadata'])]);
    expect(form.fields.map(f => f.path)).toEqual(
      names.map(n => `metadata.${n}`),
    );
    expect(field(form, 'metadata.region').dependsOn).toEqual([
      'metadata.space',
      'metadata.network',
    ]);
    expect(form.fields.every(f => f.required)).toBe(true);
    const optional = (values = {}) =>
      field(describePages([coordinate([])], values), 'metadata.space').required;
    expect(optional()).toBe(false);
    expect(optional({ 'metadata.project': 'x' })).toBe(true);
  });

  it('throws only for an invalid schema', () => {
    expect(() => describePages([])).toThrow('Invalid template schema');
    expect(() =>
      describePages([page('A', { properties: { 'bad name': {} } })]),
    ).toThrow('Invalid field path');
    expect(() =>
      describePages([page('A', { properties: { constructor: {} } })]),
    ).toThrow('Invalid field path');
  });
});
