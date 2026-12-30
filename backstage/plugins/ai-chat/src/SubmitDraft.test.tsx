import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SubmitDraft } from './SubmitDraft';
import type { RequestDraft } from './types';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));

const draft = {
  templateRef: 'template:default/vm',
  title: 'VM',
  values: {},
  fields: [{ path: 'space', title: 'Space' }],
} as unknown as RequestDraft;
const receipt = {
  taskId: 'task-0001',
  templateRef: draft.templateRef,
  submittedAt: '',
};

function setup(answers: Record<string, unknown>) {
  const request = jest.fn(async (path: string) => {
    const answer = answers[path];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const calls = {
    onDraft: jest.fn(),
    onSubmitted: jest.fn(),
    onUncertain: jest.fn(),
  };
  render(
    <SubmitDraft
      request={request}
      draft={draft}
      sessionId="s-1"
      disabled={false}
      {...calls}
    />,
  );
  return { request, ...calls };
}
const prepared = {
  '/draft/review': {},
  '/draft/submit/prepare': {
    confirmationToken: 'token-1',
    summary: {
      values: { space: 's1', vms: [{ cpu_cores: 2, disks: [100, 200] }] },
    },
  },
};
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('shows what will be sent, and sends it only on the second click', async () => {
  const { request, onSubmitted } = setup({
    ...prepared,
    '/draft/submit': { submission: receipt },
  });
  press('Submit request');
  await screen.findByRole('button', { name: 'Confirm and submit' });
  for (const text of ['Space', 's1', 'vms 1', 'cpu cores', '100, 200'])
    expect(screen.getByText(text)).toBeTruthy();
  expect(request.mock.calls.map(([path]) => path)).not.toContain(
    '/draft/submit',
  );
  press('Confirm and submit');
  await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(receipt));
  expect(request).toHaveBeenLastCalledWith('/draft/submit', {
    sessionId: 's-1',
    confirmationToken: 'token-1',
  });
});

it('can be sent again when the server says nothing was', async () => {
  const { onUncertain } = setup({
    ...prepared,
    '/draft/submit': Error('submission_blocked'),
  });
  press('Submit request');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Confirm and submit' }),
  );
  await screen.findByText(/Nothing was submitted/);
  expect(screen.getByRole('button', { name: 'Submit request' })).toBeTruthy();
  expect(onUncertain).not.toHaveBeenCalled();
});

it.each(['submission_uncertain', 'Failed to fetch'])(
  'never offers to send again after "%s"',
  async message => {
    const { onUncertain, onSubmitted } = setup({
      ...prepared,
      '/draft/submit': Error(message),
    });
    press('Submit request');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Confirm and submit' }),
    );
    await waitFor(() => expect(onUncertain).toHaveBeenCalledTimes(1));
    expect(onSubmitted).not.toHaveBeenCalled();
  },
);

it('sends a template it cannot submit to its form', async () => {
  setup({
    ...prepared,
    '/draft/submit/prepare': Error('official_form_required'),
  });
  press('Submit request');
  await screen.findByText(/only be submitted in its form/);
  expect(screen.queryByRole('button')).toBeNull();
});
