import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { FieldAskForm } from './FieldAskForm';
import type { AskField, FieldAsk, RequestDraft } from './types';

let mockHebrew = false;
jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: mockHebrew, t: (s: string) => s }),
}));

const groups = ['team-data', 'team-infra'].map(n => ({
  value: `group:default/${n}`,
  label: n,
}));
const field = (path: string, extra: Partial<AskField> = {}): AskField => ({
  path,
  page: 0,
  title: path,
  kind: 'choice',
  required: true,
  dependsOn: [],
  state: 'missing',
  ...extra,
});
const project = field('project', {
  title: 'Groups',
  kind: 'entity',
  choices: groups,
});
const space = field('space', {
  title: 'Space',
  choices: [{ value: 'prod-il', label: 'prod-il' }],
});
const network = field('network', {
  title: 'Network',
  dependsOn: ['space'],
  state: 'waiting',
  waitingFor: ['space'],
});

const draft = (
  fields: Partial<RequestDraft['fields'][number]>[] = [],
): RequestDraft => ({
  templateRef: 'template:default/linux-machine',
  title: 'Linux machine',
  values: {},
  pages: [],
  fields: fields as RequestDraft['fields'],
  readyForReview: false,
  needsBrowserSubmit: false,
  firstIncompletePage: null,
  notes: [],
  checkedAt: '',
});

function setup(
  fields: AskField[],
  {
    saved = draft(),
    current = undefined as RequestDraft | undefined,
    choices = {} as Record<string, unknown>,
    disabled = false,
  } = {},
) {
  const fetch = jest.fn(async (input: string, _init?: RequestInit) => {
    const url = new URL(input);
    const body = url.pathname.endsWith('/draft/edit')
      ? { draft: saved, review: null }
      : {
          status: 'ok',
          truncated: false,
          choices: choices[url.searchParams.get('field')!] ?? [],
        };
    return new Response(JSON.stringify(body));
  });
  // Like the page: the edited draft comes back in as the prop.
  const onDraft = jest.fn((d: RequestDraft) => redraft(d));
  const onOpenForm = jest.fn();
  const ask: FieldAsk = {
    templateRef: 'template:default/linux-machine',
    fields,
  };
  const form = (d?: RequestDraft) => (
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://x/api/ai-chat' }],
        [fetchApiRef, { fetch: fetch as any }],
      ]}
    >
      <FieldAskForm
        ask={ask}
        sessionId="s-1"
        draft={d}
        disabled={disabled}
        onDraft={onDraft}
        onOpenForm={onOpenForm}
      />
    </TestApiProvider>
  );
  const { rerender } = render(form(current));
  function redraft(d: RequestDraft) {
    rerender(form(d));
  }
  const urls = () => fetch.mock.calls.map(c => new URL(c[0]));
  return { fetch, onDraft, onOpenForm, urls, redraft };
}
const select = (name: string) =>
  screen.getByRole('combobox', { name }) as HTMLSelectElement;
const pick = (name: string, label: string) => {
  const box = select(name);
  const option = [...box.options].find(o => o.text === label)!;
  fireEvent.change(box, { target: { value: option.value } });
};
const type = (name: string, tag: string) => {
  const input = screen.getByRole('combobox', { name });
  fireEvent.change(input, { target: { value: tag } });
  fireEvent.keyDown(input, { key: 'Enter' });
};
const add = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Add to draft' }));

beforeEach(() => {
  mockHebrew = false;
});

it('renders a Groups choice box with the user’s groups', () => {
  const { fetch } = setup([project]);
  expect([...select('Groups').options].map(o => o.text)).toEqual(
    expect.arrayContaining(['team-data', 'team-infra']),
  );
  expect(fetch).not.toHaveBeenCalled();
});

it('unlocks Network once Space is chosen, and fetches its choices', async () => {
  const { urls } = setup([space, network], {
    choices: { network: [{ value: 'n1', label: 'n1' }] },
  });
  expect(select('Network').disabled).toBe(true);
  expect(screen.getByText('Choose Space first')).toBeTruthy();
  pick('Space', 'prod-il');
  await waitFor(() => expect(select('Network').disabled).toBe(false));
  await waitFor(() => expect(select('Network').options).toHaveLength(2));
  const [url] = urls();
  expect(url.pathname).toBe('/api/ai-chat/draft/choices');
  expect(url.searchParams.get('field')).toBe('network');
  expect(url.searchParams.get('sessionId')).toBe('s-1');
  expect(JSON.parse(url.searchParams.get('values')!)).toEqual({
    space: 'prod-il',
  });
});

it('adds the chosen values to the draft in one edit', async () => {
  const { fetch, onDraft } = setup([project, space]);
  pick('Groups', 'team-data');
  pick('Space', 'prod-il');
  add();
  await waitFor(() => expect(onDraft).toHaveBeenCalledWith(draft()));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetch.mock.calls[0][1]!.body))).toEqual({
    sessionId: 's-1',
    values: { project: 'group:default/team-data', space: 'prod-il' },
    language: 'en',
  });
});

it('shows the server’s reason next to an invalid field', async () => {
  setup([space], {
    saved: draft([
      {
        path: 'space',
        title: 'Space',
        state: 'invalid',
        reason: 'is not one of the allowed choices',
      },
    ]),
  });
  pick('Space', 'prod-il');
  add();
  const why = await screen.findByText('is not one of the allowed choices');
  expect(why.closest('.platform-ai-ask-field')!.textContent).toContain('Space');
});

it('sends typed values in the shape each control saves', async () => {
  const { fetch } = setup([
    field('cpu', { title: 'CPU', kind: 'number' }),
    field('backup', { title: 'Backup', kind: 'boolean' }),
    field('tags', {
      title: 'Tags',
      kind: 'tags',
      choices: [
        { value: 'db', label: 'db' },
        { value: 'web', label: 'web' },
      ],
    }),
  ]);
  fireEvent.change(screen.getByRole('textbox', { name: 'CPU' }), {
    target: { value: '4' },
  });
  type('Tags', 'web');
  add();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(JSON.parse(String(fetch.mock.calls[0][1]!.body)).values).toEqual({
    cpu: 4,
    backup: false,
    tags: ['web'],
  });
});

it('fetches the choices a reloaded conversation did not keep', async () => {
  const { urls } = setup(
    [field('project', { title: 'Groups', kind: 'entity', hasChoices: true })],
    { choices: { project: groups } },
  );
  await waitFor(() => expect(select('Groups').options).toHaveLength(3));
  expect(urls()[0].searchParams.get('field')).toBe('project');
});

it('searches on the server when there are over 12 choices', async () => {
  const many = Array.from({ length: 13 }, (_, i) => ({
    value: `v${i}`,
    label: `v${i}`,
  }));
  const { urls } = setup([field('zone', { title: 'Zone', choices: many })], {
    choices: { zone: [{ value: 'v12', label: 'v12' }] },
  });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search Zone' }), {
    target: { value: '12' },
  });
  await waitFor(() => expect(select('Zone').options).toHaveLength(2));
  expect(urls()[0].searchParams.get('search')).toBe('12');
});

it('sends a secret to the full form, with no input for it', () => {
  const { onOpenForm } = setup([
    field('adminPassword', { kind: 'secret', state: 'needs-form' }),
  ]);
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Fill this in the full form' }),
  );
  expect(onOpenForm).toHaveBeenCalled();
});

it('does not open the full form while the page is busy', () => {
  setup([field('adminPassword', { kind: 'secret', state: 'needs-form' })], {
    disabled: true,
  });
  const open = screen.getByRole('button', {
    name: 'Fill this in the full form',
  }) as HTMLButtonElement;
  expect(open.disabled).toBe(true);
});

it('speaks Hebrew and leaves option labels as written', () => {
  mockHebrew = true;
  setup([project, network, space]);
  expect(screen.getByRole('button', { name: 'הוספה לטיוטה' })).toBeTruthy();
  expect(screen.getByText('יש לבחור קודם: Space')).toBeTruthy();
  expect([...select('Groups').options].map(o => o.text)).toContain('team-data');
});

it('fetches a child’s choices again after its parent is changed and saved', async () => {
  const saved = { ...draft(), values: { space: 'prod-eu' } };
  const { urls, fetch } = setup(
    [
      field('space', {
        title: 'Space',
        state: 'filled',
        choices: ['prod-il', 'prod-eu'].map(v => ({ value: v, label: v })),
      }),
      // The reply built these under prod-il.
      field('network', {
        title: 'Network',
        dependsOn: ['space'],
        choices: [{ value: 'il-1', label: 'il-1' }],
      }),
    ],
    {
      current: { ...draft(), values: { space: 'prod-il' } },
      saved,
      choices: { network: [{ value: 'eu-1', label: 'eu-1' }] },
    },
  );
  const labels = () => [...select('Network').options].map(o => o.text);
  expect(labels()).toContain('il-1');
  expect(fetch).not.toHaveBeenCalled();
  pick('Space', 'prod-eu');
  add();
  await waitFor(() =>
    expect(urls().some(u => u.pathname.endsWith('/draft/edit'))).toBe(true),
  );
  await waitFor(() => expect(labels()).toContain('eu-1'));
  expect(labels()).not.toContain('il-1');
});

it('drops the reply’s choices when the draft’s parent has moved on', async () => {
  const parentField = field('space', { title: 'Space', state: 'filled' });
  const child = field('network', {
    title: 'Network',
    dependsOn: ['space'],
    choices: [{ value: 'il-1', label: 'il-1' }],
  });
  const { redraft, urls } = setup([parentField, child], {
    current: { ...draft(), values: { space: 'prod-il' } },
    choices: { network: [{ value: 'eu-1', label: 'eu-1' }] },
  });
  redraft({ ...draft(), values: { space: 'prod-eu' } });
  await waitFor(() =>
    expect([...select('Network').options].map(o => o.text)).toContain('eu-1'),
  );
  const asked = urls().find(u => u.searchParams.get('field') === 'network')!;
  expect(JSON.parse(asked.searchParams.get('values')!)).toEqual({
    space: 'prod-eu',
  });
});

it('clears an emptied optional text field in the draft', async () => {
  const { fetch } = setup(
    [field('notes', { title: 'Notes', kind: 'text', required: false })],
    { current: { ...draft(), values: { notes: 'old' } } },
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), {
    target: { value: '' },
  });
  add();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(JSON.parse(String(fetch.mock.calls[0][1]!.body))).toEqual({
    sessionId: 's-1',
    values: {},
    clearFields: ['notes'],
    language: 'en',
  });
});

it('takes typed tags as removable chips and saves them as a list', async () => {
  const { fetch } = setup([field('tags', { title: 'Tags', kind: 'tags' })]);
  type('Tags', 'db');
  type('Tags', 'linux');
  type('Tags', 'typo');
  fireEvent.click(screen.getByRole('button', { name: 'Remove typo' }));
  add();
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(c => String(c[0]).endsWith('/draft/edit')),
    ).toBe(true),
  );
  const edit = fetch.mock.calls.find(c =>
    String(c[0]).endsWith('/draft/edit'),
  )!;
  expect(JSON.parse(String(edit[1]!.body)).values).toEqual({
    tags: ['db', 'linux'],
  });
});
