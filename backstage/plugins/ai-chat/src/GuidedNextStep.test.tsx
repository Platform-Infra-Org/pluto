import { fireEvent, render, screen } from '@testing-library/react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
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
  render(
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://x/api/ai-chat' }],
        [fetchApiRef, { fetch: jest.fn() as any }],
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
  return { onOpenForm };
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

describe('a list whose items have fields of their own', () => {
  const machines = (values: object[], open: string[][]) => ({
    values: { machines: values },
    list: {
      path: 'machines',
      item: 'Machine',
      fields: [
        {
          ...field('machines.cpu', { title: 'CPU', kind: 'number' }),
          state: 'missing' as const,
          required: true,
        },
      ],
      open,
    },
  });
  const list = (state: DraftFieldView['state']) => [
    field('machines', { title: 'Machines', kind: 'object', state }),
  ];
  const cpu = () => screen.queryByRole('textbox', { name: /CPU/ });

  it('asks for the first machine in the chat, not in the form', () => {
    setup(list('missing'), machines([], []));
    expect(screen.getByText('Machines · Machine 1')).toBeTruthy();
    expect(cpu()).toBeTruthy();
    expect(screen.queryByText('Fill this in the full form')).toBeNull();
  });

  it('comes back to an unfinished machine', () => {
    setup(list('invalid'), machines([{ cpu: 2 }, {}], [[], ['machines.cpu']]));
    expect(screen.getByText('Machines · Machine 2')).toBeTruthy();
  });

  it('offers another machine once all are complete', () => {
    setup(list('filled'), machines([{ cpu: 2 }], [[]]));
    expect(cpu()).toBeNull();
    fireEvent.click(screen.getByText('Add another: Machine'));
    expect(screen.getByText('Machines · Machine 2')).toBeTruthy();
    expect(cpu()).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    expect(cpu()).toBeNull();
  });
});
