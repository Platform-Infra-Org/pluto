import { createFormPath } from './createForm';

const formData = (path: string) =>
  JSON.parse(new URL(path, 'http://x').searchParams.get('formData')!);

it('opens the template’s own page with the values nested, without secrets', () => {
  const path = createFormPath({
    templateRef: 'template:default/linux-array',
    values: {
      'metadata.space': 'a&b',
      'metadata.region': 'us',
      machines: [{ cpu: 2 }],
      password: '__secret_entered__',
    },
  });
  expect(path).toMatch(/^\/create\/templates\/default\/linux-array\?/);
  expect(formData(path)).toEqual({
    metadata: { space: 'a&b', region: 'us' },
    machines: [{ cpu: 2 }],
  });
});

it('never leaves the creation pages for a malformed ref', () => {
  for (const templateRef of ['template:../admin', 'https://evil.test/x'])
    expect(createFormPath({ templateRef, values: {} })).toBe('/create');
});
