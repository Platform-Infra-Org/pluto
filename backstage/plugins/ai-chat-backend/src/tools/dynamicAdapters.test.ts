import {
  normalizeFlatOptions,
  resolveHierarchicalOptions,
  readDotPath,
  inspectShape,
} from './treeOptions';

const chain = [
  'metadata.space',
  'metadata.network',
  'metadata.region',
  'metadata.island',
  'metadata.environment',
];
const treeMap = {
  'space-a': {
    networks: {
      'net-a': {
        regions: {
          'eu-west-1': {
            islands: { 'island-1': { environments: { dev: {}, prod: {} } } },
          },
        },
      },
    },
  },
  'space-b': {
    networks: {
      'net-b': {
        regions: {
          'us-east-1': {
            islands: { 'island-2': { environments: { test: {} } } },
          },
        },
      },
    },
  },
};
const treeArray = {
  spaces: [
    {
      value: 'space-a',
      label: 'Space A',
      networks: [
        {
          name: 'net-a',
          regions: [
            {
              id: 'eu-west-1',
              islands: [
                {
                  key: 'island-1',
                  environments: [{ code: 'dev', displayName: 'Development' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
const values = (r: unknown) => (r as { value: string }[]).map(x => x.value);

test('normalizes a bare list and common response wrappers', () => {
  expect(
    normalizeFlatOptions([{ value: 'eu-west-1', label: 'Ireland' }], {
      fieldName: 'region',
    }),
  ).toStrictEqual([{ value: 'eu-west-1', label: 'Ireland' }]);
  expect(
    normalizeFlatOptions(
      { options: [{ id: 'a', name: 'Option A' }] },
      { fieldName: 'region' },
    ),
  ).toStrictEqual([{ value: 'a', label: 'Option A' }]);
  expect(
    normalizeFlatOptions(
      { data: { regions: [{ code: 'eu-west-1', displayName: 'Ireland' }] } },
      { fieldName: 'region' },
    ),
  ).toStrictEqual([{ value: 'eu-west-1', label: 'Ireland' }]);
  expect(
    normalizeFlatOptions({ regions: ['eu-west-1'] }, { fieldName: 'region' }),
  ).toStrictEqual([{ value: 'eu-west-1', label: 'eu-west-1' }]);
});

test('normalizes scalar keyed option maps without leaking raw objects', () => {
  const r = normalizeFlatOptions(
    { 'eu-west-1': 'Ireland', 'us-east-1': 'Virginia' },
    { fieldName: 'region' },
  );
  expect(r.map(x => x.value)).toStrictEqual(['eu-west-1', 'us-east-1']);
});

test('supports keyed dictionaries with labelled parent branches and full cascade', () => {
  const r = resolveHierarchicalOptions(treeMap, [chain[0]], {});
  expect(values(r)).toStrictEqual(['space-a', 'space-b']);
  const selections = {
    'metadata.space': 'space-b',
    'metadata.network': 'net-b',
    'metadata.region': 'us-east-1',
    'metadata.island': 'island-2',
  };
  const final = resolveHierarchicalOptions(treeMap, chain, selections);
  expect(values(final)).toStrictEqual(['test']);
});

test('supports level-keyed arrays and mixed id/name/code field styles', () => {
  const selections = {
    'metadata.space': 'space-a',
    'metadata.network': 'net-a',
    'metadata.region': 'eu-west-1',
    'metadata.island': 'island-1',
  };
  expect(
    resolveHierarchicalOptions(treeArray, chain, selections),
  ).toStrictEqual([{ value: 'dev', label: 'Development' }]);
});

test('supports flattened coordinate records without leaking other branches', () => {
  const rows = [
    { space: 'a', network: 'x', region: 'eu', island: '1', environment: 'dev' },
    {
      space: 'a',
      network: 'x',
      region: 'eu',
      island: '1',
      environment: 'prod',
    },
    {
      space: 'b',
      network: 'y',
      region: 'us',
      island: '2',
      environment: 'test',
    },
  ];
  expect(
    values(resolveHierarchicalOptions(rows, [chain[0]], {})),
  ).toStrictEqual(['a', 'b']);
  const selected = {
    'metadata.space': 'a',
    'metadata.network': 'x',
    'metadata.region': 'eu',
    'metadata.island': '1',
  };
  expect(
    values(resolveHierarchicalOptions(rows, chain, selected)),
  ).toStrictEqual(['dev', 'prod']);
  expect(
    resolveHierarchicalOptions(rows, chain, {
      ...selected,
      'metadata.space': 'b',
    }),
  ).toStrictEqual([]);
});

test('never mix sibling branches, and invalid dependencies fail closed', () => {
  const selections = {
    'metadata.space': 'space-a',
    'metadata.network': 'net-b',
  };
  expect(() =>
    resolveHierarchicalOptions(treeMap, chain.slice(0, 3), selections),
  ).toThrow(/not valid for the current parent/);
  expect(
    resolveHierarchicalOptions(treeMap, chain.slice(0, 2), {}),
  ).toStrictEqual({
    missingDependency: 'metadata.space',
    options: [],
  });
  expect(() => resolveHierarchicalOptions(true, [chain[0]], {})).toThrow(
    /Unsupported DynamicSelect tree structure/,
  );
});

test('rejects invalid and duplicate choices and prototype paths', () => {
  expect(() =>
    normalizeFlatOptions([{ value: 'x' }, { value: 'x' }], {
      fieldName: 'region',
    }),
  ).toThrow(/duplicate/);
  expect(() => readDotPath({}, '__proto__.secret')).toThrow(
    /Invalid schema-declared treePath/,
  );
  expect(() =>
    normalizeFlatOptions([{ value: { x: 1 } }], { fieldName: 'region' }),
  ).toThrow(/no scalar/);
});

test('shape metadata report never prints option labels or dictionary identifiers', () => {
  const r = JSON.stringify(inspectShape({ coordinates: treeMap }));
  expect(r).not.toMatch(/space-a|net-a|eu-west-1|Ireland/);
  expect(r).toMatch(/coordinates/);
});
