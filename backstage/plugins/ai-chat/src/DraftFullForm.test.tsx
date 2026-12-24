import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import {
  scaffolderApiRef,
  useTemplateSecrets,
} from '@backstage/plugin-scaffolder-react';
import { formFieldsApiRef } from '@backstage/plugin-scaffolder-react/alpha';
import { DraftFullForm } from './DraftFullForm';
import type { DraftFieldView, RequestDraft } from './types';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));

const mockWorkflow = jest.fn();
jest.mock('@backstage/plugin-scaffolder-react/alpha', () => ({
  ...jest.requireActual('@backstage/plugin-scaffolder-react/alpha'),
  Workflow: (props: unknown) => mockWorkflow(props),
}));

const SECRET = 'hunter2-very-secret';
const FILE = 's3://uploads/kubeconfig.yaml';
// What the real form hands onCreate: PlatformSecret leaves only a mask.
const formValues = {
  name: 'db-1',
  vm: { size: 'm', password: '*'.repeat(SECRET.length) },
  kubeconfig: FILE,
  // A branch switched on in the form: not in the draft's fields.
  extra: { pin: '4321' },
};
// The template as the Scaffolder serves it; `extra.pin` is a password widget.
const manifest = {
  title: 'Linux machine',
  steps: [
    {
      title: 'Machine',
      schema: {
        properties: { name: { type: 'string' }, kind: { type: 'string' } },
        dependencies: {
          kind: {
            oneOf: [
              {
                properties: {
                  extra: {
                    type: 'object',
                    properties: {
                      pin: { type: 'string', 'ui:widget': 'password' },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    },
  ],
};

let mockValues: Record<string, unknown> = formValues;

/** Stands in for the real form: types the secret into context, then creates. */
function FakeWorkflow(props: any) {
  const { setSecrets } = useTemplateSecrets();
  return (
    <>
      <output data-testid="initial">
        {JSON.stringify(props.initialState)}
      </output>
      <button onClick={() => setSecrets({ password: SECRET })}>type</button>
      <button onClick={() => props.onCreate(mockValues)}>create</button>
    </>
  );
}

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
  values: {
    name: 'db-1',
    'vm.size': 'm',
    'vm.password': '__secret_entered__',
  },
  pages: [],
  fields: [
    field('name'),
    field('vm.size'),
    field('vm.password', { kind: 'secret', title: 'Password' }),
    field('kubeconfig', { kind: 'file', state: 'needs-form' }),
  ],
  readyForReview: true,
  needsBrowserSubmit: true,
  firstIncompletePage: 0,
  notes: [],
  checkedAt: '',
  ...extra,
});

function setup(
  mode: 'edit' | 'submit',
  {
    prepare = { ok: true, challenge: 'chal-1' } as unknown,
    schema = async (): Promise<unknown> => manifest,
    recordStatus = 200,
    gate = Promise.resolve(),
  } = {},
) {
  const calls: string[] = [];
  const synced = draft({ readyForReview: true });
  const fetch = jest.fn(async (input: string, _init?: RequestInit) => {
    const path = new URL(input).pathname.replace(/^\/api\/ai-chat/, '');
    calls.push(path);
    if (path === '/draft/sync')
      return new Response(JSON.stringify({ draft: synced, review: null }));
    if (path === '/draft/browser-submit/prepare') {
      await gate;
      return new Response(JSON.stringify(prepare));
    }
    if (path === '/draft/browser-submit/record')
      return new Response(JSON.stringify({ error: 'not_prepared' }), {
        status: recordStatus,
      });
    return new Response(JSON.stringify({ ok: true }));
  });
  const scaffold = jest.fn(async () => {
    calls.push('scaffold');
    return { taskId: 'task-0001-abcd' };
  });
  const getTemplateParameterSchema = jest.fn(schema);
  const onDraft = jest.fn();
  const onClose = jest.fn();
  const onSubmitted = jest.fn();
  render(
    <TestApiProvider
      apis={[
        [fetchApiRef, { fetch: fetch as any }],
        [
          discoveryApiRef,
          { getBaseUrl: async () => 'http://localhost/api/ai-chat' },
        ],
        [scaffolderApiRef, { scaffold, getTemplateParameterSchema } as any],
        [formFieldsApiRef, { loadFormFields: async () => [] }],
      ]}
    >
      <DraftFullForm
        draft={draft()}
        sessionId="s-1"
        mode={mode}
        onDraft={onDraft}
        onClose={onClose}
        onSubmitted={onSubmitted}
      />
    </TestApiProvider>,
  );
  const bodyOf = (path: string) =>
    JSON.parse(
      fetch.mock.calls.find(([u]) => u.endsWith(path))![1]!.body as string,
    );
  return {
    calls,
    fetch,
    scaffold,
    onDraft,
    onClose,
    onSubmitted,
    synced,
    bodyOf,
  };
}

beforeEach(() => {
  mockValues = formValues;
  mockWorkflow.mockReset();
  mockWorkflow.mockImplementation(FakeWorkflow);
});

describe('DraftFullForm', () => {
  it('prefills the form without the secret marker, nested as the form holds it', async () => {
    setup('edit');
    const initial = JSON.parse(
      (await screen.findByTestId('initial')).textContent!,
    );
    expect(initial).toEqual({ name: 'db-1', vm: { size: 'm' } });
  });

  it('edit mode syncs markers only, never the secret or file, and never scaffolds', async () => {
    const t = setup('edit');
    fireEvent.click(await screen.findByText('type'));
    fireEvent.click(screen.getByText('create'));
    await waitFor(() => expect(t.onClose).toHaveBeenCalled());
    expect(t.calls).toEqual(['/draft/sync']);
    expect(t.scaffold).not.toHaveBeenCalled();
    const body = t.bodyOf('/draft/sync');
    expect(body).toEqual({
      sessionId: 's-1',
      language: 'en',
      formData: {
        name: 'db-1',
        vm: { size: 'm' },
        extra: {},
        'vm.password': '__secret_entered__',
        kubeconfig: '__secret_entered__',
        'extra.pin': '__secret_entered__',
      },
    });
    const sent = JSON.stringify(t.fetch.mock.calls);
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain('***');
    expect(sent).not.toContain(FILE);
    expect(sent).not.toContain('4321');
    expect(t.onDraft).toHaveBeenCalledWith(t.synced);
    // The review step is only for submitting.
    expect(
      mockWorkflow.mock.calls[0][0].components.ReviewStepComponent,
    ).toBeDefined();
  });

  it('submit mode: sync, prepare, scaffold with the context secret, record, in that order', async () => {
    const t = setup('submit');
    fireEvent.click(await screen.findByText('type'));
    fireEvent.click(screen.getByText('create'));
    await waitFor(() => expect(t.onSubmitted).toHaveBeenCalled());
    expect(t.calls).toEqual([
      '/draft/sync',
      '/draft/browser-submit/prepare',
      'scaffold',
      '/draft/browser-submit/record',
    ]);
    expect(t.scaffold).toHaveBeenCalledWith({
      templateRef: 'template:default/linux-machine',
      values: formValues,
      secrets: { password: SECRET },
    });
    expect(t.bodyOf('/draft/browser-submit/record')).toEqual({
      sessionId: 's-1',
      challenge: 'chal-1',
      taskId: 'task-0001-abcd',
    });
    expect(t.onSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task-0001-abcd',
        templateRef: 'template:default/linux-machine',
      }),
    );
    // The secret and the file went only to the Scaffolder.
    const sent = JSON.stringify(t.fetch.mock.calls);
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain(FILE);
    expect(
      mockWorkflow.mock.calls[0][0].components?.ReviewStepComponent,
    ).toBeUndefined();
  });

  it('a refused prepare shows the reasons and never scaffolds', async () => {
    const refused = draft({
      fields: [
        field('name', {
          title: 'Name',
          state: 'invalid',
          reason: 'Name is taken',
        }),
      ],
    });
    const t = setup('submit', { prepare: { ok: false, draft: refused } });
    fireEvent.click(await screen.findByText('create'));
    await screen.findByText(/Name is taken/);
    expect(t.scaffold).not.toHaveBeenCalled();
    expect(t.calls).not.toContain('/draft/browser-submit/record');
    expect(t.onDraft).toHaveBeenLastCalledWith(refused);
    expect(t.onSubmitted).not.toHaveBeenCalled();
  });

  it('strips secrets and files inside lists of objects, at any depth', async () => {
    mockValues = {
      name: 'db-1',
      disks: [
        {
          label: 'data',
          password: 'list-secret-1',
          key: 's3://uploads/disk.pem',
          more: [{ token: 'deep-token-9', note: 'ok' }],
        },
      ],
    };
    const listManifest = {
      steps: [
        {
          schema: {
            properties: {
              name: { type: 'string' },
              disks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    password: { type: 'string' },
                    key: { type: 'string', 'ui:field': 'PlatformFile' },
                    more: {
                      type: 'array',
                      items: { properties: { token: { type: 'string' } } },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    };
    const t = setup('edit', { schema: async () => listManifest });
    fireEvent.click(await screen.findByText('create'));
    await waitFor(() => expect(t.onClose).toHaveBeenCalled());
    const sent = JSON.stringify(t.fetch.mock.calls);
    for (const secret of ['list-secret-1', 's3://uploads', 'deep-token-9'])
      expect(sent).not.toContain(secret);
    expect(t.bodyOf('/draft/sync').formData.disks).toEqual([
      { label: 'data', more: [{ note: 'ok' }] },
    ]);
  });

  it('refuses to sync or submit when the schema uses $ref', async () => {
    const refManifest = {
      steps: [
        {
          schema: {
            definitions: { creds: { type: 'string' } },
            properties: { name: { $ref: '#/definitions/creds' } },
          },
        },
      ],
    };
    const t = setup('submit', { schema: async () => refManifest });
    fireEvent.click(await screen.findByText('create'));
    await screen.findByRole('link', { name: /Open on the template page/ });
    expect(t.calls).toEqual([]);
    expect(t.scaffold).not.toHaveBeenCalled();
  });

  it('fails closed when the template schema cannot be read', async () => {
    const t = setup('submit', {
      schema: async () => {
        throw new Error('503');
      },
    });
    fireEvent.click(await screen.findByText('create'));
    await screen.findByRole('alert');
    expect(t.calls).toEqual([]);
    expect(t.scaffold).not.toHaveBeenCalled();
    expect(t.onSubmitted).not.toHaveBeenCalled();
  });

  it('a submission the server could not record is still shown, marked unrecorded', async () => {
    const t = setup('submit', { recordStatus: 409 });
    fireEvent.click(await screen.findByText('create'));
    await waitFor(() => expect(t.onSubmitted).toHaveBeenCalled());
    expect(t.onSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'task-0001-abcd', unrecorded: true }),
    );
  });

  it('keeps Back disabled while a submit is in flight', async () => {
    let release = () => {};
    const gate = new Promise<void>(r => {
      release = r;
    });
    const t = setup('submit', { gate });
    const back = await screen.findByRole('button', {
      name: 'Back to the checklist',
    });
    // The panel's own button styles don't reach the form: the design system's do.
    expect(back.className).toContain('sc-btn');
    fireEvent.click(screen.getByText('create'));
    await waitFor(() =>
      expect(t.calls).toContain('/draft/browser-submit/prepare'),
    );
    expect((back as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(back);
    expect(t.onClose).not.toHaveBeenCalled();
    release();
    await waitFor(() => expect(t.onSubmitted).toHaveBeenCalled());
  });

  it('falls back to the template page when the form throws', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockWorkflow.mockImplementation(() => {
      throw new Error('alpha API changed');
    });
    setup('edit');
    const link = await screen.findByRole('link', {
      name: /Open on the template page/,
    });
    expect(link.getAttribute('href')).toBe(
      '/create/templates/default/linux-machine',
    );
  });
});
