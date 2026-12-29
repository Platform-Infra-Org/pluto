import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { formFieldsApiRef } from '@backstage/plugin-scaffolder-react/alpha';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { RealFieldForm } from './RealFieldForm';
import type { RequestDraft } from './types';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));

const schema = {
  type: 'object',
  required: ['machines'],
  properties: {
    machines: {
      type: 'array',
      title: 'Machines',
      'ui:field': 'PlatformDropHidden',
      items: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', title: 'Name' },
          static: { type: 'boolean', title: 'Static', default: false },
          disks: {
            type: 'array',
            title: 'Disks',
            items: {
              type: 'object',
              properties: {
                size: { type: 'integer', title: 'Size', default: 80 },
              },
            },
          },
        },
        dependencies: {
          static: {
            oneOf: [
              { properties: { static: { const: false } } },
              {
                properties: {
                  static: { const: true },
                  ip: { type: 'string', title: 'IP' },
                },
              },
            ],
          },
        },
      },
    },
  },
};

const draftOf = (
  machines: unknown,
  state: 'filled' | 'invalid' | 'missing' = 'filled',
): RequestDraft => ({
  templateRef: 'template:default/vms',
  title: 'VMs',
  values: { project: 'p', ...(machines ? { machines } : {}) },
  pages: [],
  fields: [
    {
      path: 'machines',
      page: 1,
      title: 'Machines',
      kind: 'object',
      state,
      ...(state === 'invalid' ? { reason: 'Machine 1 still needs Name' } : {}),
    },
  ],
  readyForReview: state === 'filled',
  needsBrowserSubmit: false,
  firstIncompletePage: null,
  notes: [],
  checkedAt: '',
});

async function setup(first: RequestDraft, page: object | number = schema) {
  const saved: any[] = [];
  const onDone = jest.fn();
  const onOpenForm = jest.fn();
  let change: (d: RequestDraft) => void = () => {};
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/draft/field'))
      return typeof page === 'number'
        ? new Response('{}', { status: page })
        : new Response(JSON.stringify({ schema: page }));
    const body = JSON.parse(String(init!.body));
    saved.push(body);
    const list = body.values.machines ?? [];
    return new Response(
      JSON.stringify({
        draft: draftOf(
          list,
          list.length && list.every((m: any) => m.name) ? 'filled' : 'invalid',
        ),
      }),
    );
  });
  const Host = () => {
    const [draft, setDraft] = useState(first);
    change = setDraft;
    return (
      <>
        <RealFieldForm
          field={draft.fields[0]}
          draft={draft}
          sessionId="s-1"
          onDraft={setDraft}
          onDone={onDone}
          onOpenForm={onOpenForm}
        />
        <button>message box</button>
      </>
    );
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://x/api/ai-chat' }],
        [fetchApiRef, { fetch: fetch as any }],
        [
          formFieldsApiRef,
          {
            loadFormFields: async () => [
              {
                name: 'PlatformDropHidden',
                // The real one wraps the same control.
                component: (props: any) => {
                  const { ArrayField } = props.registry.fields;
                  return <ArrayField {...props} />;
                },
              } as any,
            ],
          },
        ],
      ]}
    >
      <Host />
    </TestApiProvider>,
  );
  return { saved, onDone, onOpenForm, change: (d: RequestDraft) => change(d) };
}
const leave = (from: HTMLElement) =>
  fireEvent.blur(from, { relatedTarget: screen.getByText('message box') });

it('fills a machine with an extra disk in the real form, and saves it', async () => {
  const { saved, onDone } = await setup(draftOf([{ name: 'web' }]));
  const name = (await screen.findByLabelText(/Name/)) as HTMLInputElement;
  expect(name.value).toBe('web');
  const add = screen.getAllByRole('button', { name: /add/i });
  // The machine's own "add disk" comes before the list's "add machine".
  fireEvent.click(add[0]);
  expect(((await screen.findByLabelText(/Size/)) as any).value).toBe('80');
  fireEvent.click(screen.getByLabelText(/Static/));
  fireEvent.change(await screen.findByLabelText(/IP/), {
    target: { value: '10.0.0.1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    sessionId: 's-1',
    fromControl: true,
    values: {
      machines: [
        { name: 'web', static: true, ip: '10.0.0.1', disks: [{ size: 80 }] },
      ],
    },
  });
  expect(Object.keys(saved[0].values)).toEqual(['machines']);
});

it('lays lists out flat, and duplicates and removes a machine', async () => {
  await setup(draftOf([{ name: 'web' }]));
  await screen.findByLabelText(/Name/);
  // The page's cards and grids would narrow the fields at every level.
  const form = document.querySelector('.platform-ai-real-form form')!;
  expect(form.querySelector('.MuiPaper-root, .MuiGrid-container')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /copy/i }));
  const names = () =>
    screen.getAllByLabelText(/Name/).map(e => (e as HTMLInputElement).value);
  expect(names()).toEqual(['web', 'web']);
  fireEvent.change(screen.getAllByLabelText(/Name/)[1], {
    target: { value: 'db' },
  });
  fireEvent.click(screen.getAllByRole('button', { name: /remove/i })[0]);
  expect(names()).toEqual(['db']);
});

it('keeps an unfinished machine when the user leaves the form', async () => {
  const { saved, onDone, onOpenForm } = await setup(draftOf([{}], 'invalid'));
  const name = (await screen.findByLabelText(/Name/)) as HTMLInputElement;
  fireEvent.click(screen.getByLabelText(/Static/));
  leave(name);
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0].values.machines).toEqual([{ static: true, disks: [] }]);
  // Still the same form, and nothing is sent twice.
  expect(screen.getByLabelText(/Name/)).toBe(name);
  leave(name);
  // To the full form with the newest values.
  fireEvent.change(name, { target: { value: 'db' } });
  fireEvent.click(screen.getByText('Continue in the full form'));
  await waitFor(() => expect(onOpenForm).toHaveBeenCalled());
  expect(saved).toHaveLength(2);
  expect(onOpenForm.mock.calls[0][1].values.machines[0].name).toBe('db');
  expect(onDone).not.toHaveBeenCalled();
});

it('does not save past a missing required value', async () => {
  const { saved, onDone } = await setup(draftOf([{}], 'invalid'));
  const name = (await screen.findByLabelText(/Name/)) as HTMLInputElement;
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(name.validity.valueMissing).toBe(true);
  expect(saved).toEqual([]);
  expect(onDone).not.toHaveBeenCalled();
});

it('shows a value the assistant changed meanwhile', async () => {
  const { change } = await setup(draftOf([{ name: 'web' }]));
  await screen.findByLabelText(/Name/);
  change(draftOf([{ name: 'mail' }]));
  await waitFor(() =>
    expect((screen.getByLabelText(/Name/) as HTMLInputElement).value).toBe(
      'mail',
    ),
  );
});

it('leads to the full form when the field has no form here', async () => {
  const { onOpenForm } = await setup(draftOf(undefined, 'missing'), 404);
  await screen.findByText('This field can only be filled in the full form.');
  fireEvent.click(screen.getByText('Continue in the full form'));
  await waitFor(() => expect(onOpenForm).toHaveBeenCalled());
});
