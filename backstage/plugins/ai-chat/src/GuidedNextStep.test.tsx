import { fireEvent, render, screen } from '@testing-library/react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { formFieldsApiRef } from '@backstage/plugin-scaffolder-react/alpha';
import { TestApiProvider } from '@backstage/test-utils';
import { GuidedNextStep } from './GuidedNextStep';
import type { DraftFieldView, RequestDraft } from './types';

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

function setup(fields: DraftFieldView[], extra: Partial<RequestDraft> = {}) {
  const onOpenForm = jest.fn();
  const { unmount } = render(
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://x/api/ai-chat' }],
        [fetchApiRef, { fetch: jest.fn(() => new Promise(() => {})) as any }],
        [formFieldsApiRef, { loadFormFields: async () => [] }],
      ]}
    >
      <GuidedNextStep
        draft={{
          templateRef: 'template:default/linux-machine',
          title: 'Linux machine',
          values: {},
          pages: [],
          fields,
          readyForReview: false,
          needsBrowserSubmit: false,
          firstIncompletePage: 0,
          notes: [],
          checkedAt: '',
          ...extra,
        }}
        sessionId="s-1"
        disabled={false}
        onChange={jest.fn()}
        onOpenForm={onOpenForm}
      />
    </TestApiProvider>,
  );
  return { onOpenForm, unmount };
}
const deadEnd = () => screen.queryByText('Some fields need a look');

it('asks again for a refused value, with the reason', () => {
  setup(
    [field('name', { state: 'invalid', value: 'A B', reason: 'No spaces' })],
    {
      values: { name: 'A B' },
    },
  );
  const box = screen.getByRole('textbox', { name: /name/ }) as HTMLInputElement;
  expect(box.value).toBe('A B');
  expect(screen.getByText('No spaces')).toBeTruthy();
  expect(deadEnd()).toBeNull();
});

it('asks for the optional field another one waits for', () => {
  setup([
    field('network', { state: 'waiting', waitingFor: ['space'] }),
    field('space', { state: 'optional' }),
  ]);
  expect(screen.getByRole('textbox', { name: /space/ })).toBeTruthy();
  expect(deadEnd()).toBeNull();
});

it('opens the form at a field the chat cannot fill', () => {
  const { onOpenForm } = setup([
    field('adminPassword', { kind: 'secret', state: 'needs-form' }),
  ]);
  fireEvent.click(
    screen.getByRole('button', { name: 'Fill this in the full form' }),
  );
  expect(onOpenForm).toHaveBeenCalledWith('adminPassword');
  expect(deadEnd()).toBeNull();
});

it('asks a refused list item by item, not as one field', () => {
  setup([field('cpu'), field('more', { kind: 'unknown', state: 'invalid' })], {
    values: { cpu: 4, more: [{}] },
    repeat: { path: 'more', keys: ['cpu'], item: 'Machine', open: [['cpu']] },
  });
  expect(screen.getByText(/Machine 1/)).toBeTruthy();
  expect(screen.getByRole('textbox', { name: /cpu/ })).toBeTruthy();
});

const realForm = (title: string) =>
  screen.queryByRole('region', { name: title });

it('asks a list of objects in the chat, in page order', () => {
  const machines = field('machines', {
    title: 'Machines',
    kind: 'object',
    state: 'missing',
    page: 1,
  });
  const { unmount } = setup([
    field('owner', { state: 'missing' }),
    machines,
    field('note', { state: 'missing', page: 2 }),
  ]);
  expect(screen.getByRole('textbox', { name: /owner/ })).toBeTruthy();
  expect(realForm('Machines')).toBeNull();
  unmount();
  setup([
    field('owner'),
    machines,
    field('note', { state: 'missing', page: 2 }),
  ]);
  expect(realForm('Machines')).toBeTruthy();
  expect(screen.queryByText('Fill this in the full form')).toBeNull();
});

it('reopens a complete list, and offers an optional one', () => {
  setup(
    [
      field('machines', { title: 'Machines', kind: 'object' }),
      field('extras', { title: 'Extras', kind: 'object', state: 'optional' }),
    ],
    { values: { machines: [{}, {}] } },
  );
  expect(screen.getByText('Review in the form')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add Extras' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Machines (2)' }));
  expect(realForm('Machines')).toBeTruthy();
});
