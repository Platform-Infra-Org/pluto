import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { DraftWorkspaceV302, matchesPreview } from './DraftWorkspaceV302';
import { GuidedNextStep } from './GuidedNextStep';
import type { DraftFieldView, DraftReview, RequestDraft } from './types';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));

const field = (
  path: string,
  extra: Partial<DraftFieldView> = {},
): DraftFieldView => ({
  path,
  page: 0,
  title: path,
  kind: 'text',
  state: 'filled',
  ...extra,
});

const draft = (extra: Partial<RequestDraft> = {}): RequestDraft => ({
  templateRef: 'template:default/linux-machine',
  title: 'Linux machine',
  values: { name: 'db-1', adminPassword: '__secret_entered__' },
  pages: [
    { index: 0, title: 'Metadata', filled: 1, total: 1 },
    { index: 1, title: 'Network', filled: 1, total: 3 },
  ],
  fields: [
    field('name', { title: 'Name', value: 'db-1' }),
    field('adminPassword', {
      page: 1,
      title: 'Password',
      kind: 'secret',
      value: '__secret_entered__',
    }),
    field('space', {
      page: 1,
      title: 'Space',
      kind: 'choice',
      state: 'missing',
    }),
    field('zone', {
      page: 1,
      title: 'Zone',
      kind: 'choice',
      state: 'waiting',
      waitingFor: ['space'],
    }),
  ],
  readyForReview: false,
  needsBrowserSubmit: false,
  firstIncompletePage: 1,
  notes: [],
  checkedAt: '2026-12-23T00:00:00.000Z',
  ...extra,
});

const apis = (fetch: any) =>
  [
    [discoveryApiRef, { getBaseUrl: async () => 'http://x/api/ai-chat' }],
    [fetchApiRef, { fetch }],
  ] as const;

const choicesFetch = () =>
  jest.fn(async (_input: string) => ({
    ok: true,
    json: async () => ({
      status: 'ok',
      truncated: false,
      choices: [{ value: 's1', label: 'Space one' }],
    }),
  }));

function setup(
  current = draft(),
  {
    request = jest.fn(async () => ({})) as jest.Mock,
    review = null as DraftReview | null,
  } = {},
) {
  const fetch = choicesFetch();
  const onChange = jest.fn();
  const onOpenForm = jest.fn();
  const panel = (d: RequestDraft, r: DraftReview | null) => (
    <TestApiProvider apis={apis(fetch)}>
      <DraftWorkspaceV302
        request={request}
        draft={d}
        review={r}
        sessionId="s-1"
        enabled
        disabled={false}
        receipt={null}
        onSubmission={jest.fn()}
        onChange={onChange}
        onOpenForm={onOpenForm}
      />
    </TestApiProvider>
  );
  const { rerender, container } = render(panel(current, review));
  return {
    fetch,
    request,
    onChange,
    onOpenForm,
    container,
    update: (d: RequestDraft, r: DraftReview | null = null) =>
      rerender(panel(d, r)),
  };
}

const button = (name: string) =>
  screen.getByRole('button', { name }) as HTMLButtonElement;

it('groups the rows under page titles with counters', () => {
  setup();
  expect(
    screen.getByRole('heading', { name: 'Metadata · 1 of 1' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('heading', { name: 'Network · 1 of 3' }),
  ).toBeTruthy();
  expect(screen.getByText('db-1')).toBeTruthy();
});

it('opens the choices of a missing row and saves the pick', async () => {
  const saved = draft({ values: { name: 'db-1', space: 's1' } });
  const request = jest.fn(async () => ({ draft: saved, review: null }));
  const { onChange } = setup(draft(), { request });
  const space = screen.getByRole('combobox', {
    name: 'Space',
  }) as HTMLSelectElement;
  await waitFor(() => expect(space.options).toHaveLength(2));
  fireEvent.change(space, { target: { value: space.options[1].value } });
  fireEvent.click(button('Save Space'));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(saved, null));
  expect(request).toHaveBeenCalledWith('/draft/edit', {
    sessionId: 's-1',
    values: { space: 's1' },
    language: 'en',
  });
});

it('drops an unsaved child pick once its parent is saved anew', async () => {
  const fields = (space: string) => [
    field('space', { title: 'Space', kind: 'choice', value: space }),
    field('zone', {
      title: 'Zone',
      kind: 'choice',
      state: 'missing',
      dependsOn: ['space'],
    }),
  ];
  const { update } = setup(
    draft({ values: { space: 's0' }, fields: fields('s0') }),
  );
  const zone = () =>
    screen.getByRole('combobox', { name: 'Zone' }) as HTMLSelectElement;
  await waitFor(() => expect(zone().options).toHaveLength(2));
  fireEvent.change(zone(), { target: { value: zone().options[1].value } });
  expect(button('Save Zone').disabled).toBe(false);
  update(draft({ values: { space: 's2' }, fields: fields('s2') }));
  await waitFor(() => expect(button('Save Zone').disabled).toBe(true));
  expect(zone().value).toBe('');
});

it('waits for the parent of a waiting row', () => {
  setup();
  expect(
    (screen.getByRole('combobox', { name: 'Zone' }) as HTMLSelectElement)
      .disabled,
  ).toBe(true);
  expect(screen.getByText('Choose Space first')).toBeTruthy();
});

it('says a secret was entered and never shows a value', () => {
  const { container } = setup();
  expect(screen.getByText('entered')).toBeTruthy();
  expect(container.innerHTML).not.toContain('__secret_entered__');
});

it('shows an invalid reason, and sends needs-form rows to the form', () => {
  const { onOpenForm } = setup(
    draft({
      fields: [
        field('name', { state: 'invalid', reason: 'is taken', value: 'db-1' }),
        field('keyFile', { kind: 'file', state: 'needs-form' }),
        field('limits', {
          kind: 'object',
          state: 'invalid',
          reason: 'is over the quota',
          value: { cpu: 99 },
        }),
      ],
    }),
  );
  expect(screen.getByText('is taken')).toBeTruthy();
  expect(screen.getByText('is over the quota')).toBeTruthy();
  fireEvent.click(button('Fill in the form keyFile'));
  expect(onOpenForm).toHaveBeenCalledWith('keyFile');
});

it('opens the full form', () => {
  const { onOpenForm } = setup();
  fireEvent.click(button('Open the full form'));
  expect(onOpenForm).toHaveBeenCalledWith();
});

it('disables submit until the draft is ready', () => {
  setup();
  expect(button('Confirm details and continue').disabled).toBe(true);
});

it('submits a secret draft in the form', () => {
  const { onOpenForm, request } = setup(
    draft({
      needsBrowserSubmit: true,
      readyForReview: true,
      fields: draft().fields.slice(0, 2),
    }),
  );
  expect(
    screen.queryByRole('button', { name: 'Confirm details and continue' }),
  ).toBeNull();
  fireEvent.click(button('Review and submit in the form'));
  expect(onOpenForm).toHaveBeenCalledWith(undefined, true);
  expect(request).not.toHaveBeenCalled();
});

it('disables the form submit while a field the form does not take is missing', () => {
  setup(draft({ needsBrowserSubmit: true }));
  expect(button('Review and submit in the form').disabled).toBe(true);
});

it('enables the form submit when only a required secret is left', () => {
  const [name, secret] = draft().fields;
  setup(
    draft({
      needsBrowserSubmit: true,
      fields: [name, { ...secret, state: 'needs-form', value: undefined }],
    }),
  );
  expect(button('Review and submit in the form').disabled).toBe(false);
});

it('adopts the draft the server says changed, and shows its notes', async () => {
  const changed = draft({
    notes: ['zone was removed from the template'],
    checkedAt: '2026-12-23T00:01:00.000Z',
  });
  const request = jest.fn(async () => {
    throw Object.assign(new Error('draft_changed'), { draft: changed });
  });
  const review = { fingerprint: 'f', confirmedAt: 'now' };
  const { onChange, update } = setup(draft({ readyForReview: true }), {
    request,
    review,
  });
  fireEvent.click(button('Continue to confirmation'));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(changed, null));
  update(changed);
  expect(screen.getByRole('alert').textContent).toContain('draft changed');
  expect(screen.getByText('zone was removed from the template')).toBeTruthy();
});

it('treats a draft changed at the last step as blocked, not uncertain', async () => {
  const current = draft({ values: { name: 'db-1' }, readyForReview: true });
  const changed = draft({ checkedAt: '2026-12-23T00:01:00.000Z' });
  const request = jest.fn(async (path: string) => {
    if (path === '/draft/submit')
      throw Object.assign(new Error('draft_changed'), { draft: changed });
    return {
      confirmationToken: 't',
      expiresInSeconds: 120,
      summary: {
        templateRef: current.templateRef,
        values: { name: 'db-1' },
      },
    };
  });
  const { onChange } = setup(current, {
    request,
    review: { fingerprint: 'f', confirmedAt: 'now' },
  });
  fireEvent.click(button('Continue to confirmation'));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Submit request' }),
  );
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(changed, null));
  expect(screen.queryByText(/Task creation is unconfirmed/)).toBeNull();
});

it('matches a preview holding lists and nested values', () => {
  const current = draft({
    values: { owners: ['a', 'b'], 'network.zone': 'z1' },
  });
  const preview = (values: Record<string, unknown>) => ({
    confirmationToken: 't',
    expiresInSeconds: 1,
    summary: { templateRef: current.templateRef, values },
  });
  expect(
    matchesPreview(
      current,
      preview({ network: { zone: 'z1' }, owners: ['a', 'b'] }),
    ),
  ).toBe(true);
  expect(
    matchesPreview(
      current,
      preview({ network: { zone: 'z1' }, owners: ['a'] }),
    ),
  ).toBe(false);
});

it('guides to the next missing field on the new shape', () => {
  render(
    <TestApiProvider apis={apis(choicesFetch())}>
      <GuidedNextStep
        draft={draft()}
        sessionId="s-1"
        disabled={false}
        onChange={jest.fn()}
        onOpenDraft={jest.fn()}
        onOpenForm={jest.fn()}
      />
    </TestApiProvider>,
  );
  expect(screen.getByRole('combobox', { name: 'Space' })).toBeTruthy();
  expect(screen.getByText('2/4')).toBeTruthy();
});

it('shows each item of a list on its own line, named like the form fields', () => {
  setup(
    draft({
      fields: [
        field('cpu', { title: 'CPU cores', value: 8 }),
        field('more', {
          title: 'Additional machines',
          kind: 'object',
          value: [{ cpu: 8 }, { cpu: 16 }] as any,
        }),
      ],
    }),
  );
  const text = document.body.textContent ?? '';
  expect(text).toContain('CPU cores 8');
  expect(text).toContain('CPU cores 16');
  expect(text).not.toContain('object Object');
});

it('asks for an extra machine’s own values in the chat and saves them into it', async () => {
  const fetch = jest.fn(async (input: string, init?: RequestInit) => ({
    ok: true,
    json: async () =>
      String(input).includes('/draft/edit')
        ? { draft: JSON.parse(String(init?.body)) }
        : { status: 'ok', truncated: false, choices: [] },
  }));
  const current = draft({
    values: { cpu: 8, more: [{}] },
    fields: [
      field('cpu', { title: 'CPU cores', kind: 'number' as any, value: 8 }),
      field('more', {
        title: 'Additional machines',
        kind: 'object',
        state: 'invalid',
        value: [{}] as any,
      }),
    ],
    repeat: { path: 'more', keys: ['cpu'], item: 'Machine' },
  });
  render(
    <TestApiProvider apis={apis(fetch)}>
      <GuidedNextStep
        draft={current}
        sessionId="s-1"
        disabled={false}
        onChange={jest.fn()}
        onOpenDraft={jest.fn()}
        onOpenForm={jest.fn()}
      />
    </TestApiProvider>,
  );
  expect(screen.getByText(/Additional machines · Machine 1/)).toBeTruthy();
  const cpu = screen.getByLabelText(/CPU cores/) as HTMLInputElement;
  // Empty: the main machine's 8 is not this one's.
  expect(cpu.value).toBe('');
  fireEvent.change(cpu, { target: { value: '16' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to draft' }));
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(([u]) => String(u).includes('/draft/edit')),
    ).toBe(true),
  );
  const [, init] = fetch.mock.calls.find(([u]) =>
    String(u).includes('/draft/edit'),
  )!;
  // Only this machine's values: the server merges them into the list as it is.
  expect(JSON.parse(String(init!.body))).toMatchObject({
    values: {},
    item: { path: 'more', index: 0, values: { cpu: 16 } },
  });
});

it('loads an extra machine’s dependent choices under the parent it depends on', async () => {
  const fetch = jest.fn(async (_input: string) => ({
    ok: true,
    json: async () => ({ status: 'ok', truncated: false, choices: [] }),
  }));
  const current = draft({
    values: { environment: 'prod', diskPolicy: 'fast', more: [{}] },
    fields: [
      field('environment', { title: 'Environment', value: 'prod' }),
      field('diskPolicy', {
        title: 'Disk policy',
        kind: 'choice',
        value: 'fast',
        dependsOn: ['environment'],
      }),
      field('more', {
        title: 'Additional machines',
        kind: 'object',
        state: 'invalid',
        value: [{}] as any,
      }),
    ],
    repeat: { path: 'more', keys: ['diskPolicy'], item: 'Machine' },
  });
  render(
    <TestApiProvider apis={apis(fetch)}>
      <GuidedNextStep
        draft={current}
        sessionId="s-1"
        disabled={false}
        onChange={jest.fn()}
        onOpenDraft={jest.fn()}
        onOpenForm={jest.fn()}
      />
    </TestApiProvider>,
  );
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(([u]) => String(u).includes('/draft/choices')),
    ).toBe(true),
  );
  const [url] = fetch.mock.calls.find(([u]) =>
    String(u).includes('/draft/choices'),
  )!;
  // The shared environment, as the main machine's choices would be.
  expect(
    JSON.parse(new URL(url, 'http://x').searchParams.get('values')!),
  ).toEqual({ environment: 'prod' });
});
