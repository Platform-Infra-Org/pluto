import { fireEvent, render, screen } from '@testing-library/react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { MockConfigApi, TestApiProvider } from '@backstage/test-utils';
import { AiChatPage } from './AiChatPage';
import type { RequestDraft } from './types';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));
// The real form is DraftFullForm's own test; here only who it locks out.
jest.mock('./DraftFullForm', () => ({
  DraftFullForm: ({
    mode,
    onBusy,
  }: {
    mode: string;
    onBusy: (busy: boolean) => void;
  }) => {
    // Submitting: the form says it is busy from the start.
    require('react').useEffect(() => onBusy(mode === 'submit'), [mode, onBusy]);
    return <p data-testid="full-form">{mode}</p>;
  },
}));
// Any way back to the form from the chat, whether or not it honours disabled.
jest.mock('./GuidedNextStep', () => ({
  GuidedNextStep: ({ onOpenForm }: { onOpenForm: (path: string) => void }) => (
    <button type="button" onClick={() => onOpenForm('name')}>
      open the form
    </button>
  ),
}));

const secretDraft: RequestDraft = {
  templateRef: 'template:default/linux-machine',
  title: 'Linux machine',
  values: { name: 'db-1', adminPassword: '__secret_entered__' },
  pages: [{ index: 0, title: 'Machine', filled: 2, total: 2 }],
  fields: [
    { path: 'name', page: 0, title: 'Name', kind: 'text', state: 'filled' },
    {
      path: 'adminPassword',
      page: 0,
      title: 'Password',
      kind: 'secret',
      state: 'filled',
    },
  ],
  readyForReview: true,
  needsBrowserSubmit: true,
  firstIncompletePage: null,
  notes: [],
  checkedAt: '2026-12-23T00:00:00.000Z',
};

function setup() {
  localStorage.setItem('platform-ai-conversation', 'c-1');
  const fetch = jest.fn(async (input: string) => {
    const path = new URL(input).pathname;
    const body = path.endsWith('/capabilities')
      ? { submissionEnabled: true }
      : path.endsWith('/conversations/c-1')
      ? { transcript: [], draft: secretDraft, submission: null }
      : path.endsWith('/conversations')
      ? { conversations: [] }
      : {};
    return new Response(JSON.stringify(body));
  });
  render(
    <TestApiProvider
      apis={[
        [fetchApiRef, { fetch: fetch as any }],
        [configApiRef, new MockConfigApi({})],
        [
          discoveryApiRef,
          { getBaseUrl: async () => 'http://localhost/api/ai-chat' },
        ],
      ]}
    >
      <AiChatPage />
    </TestApiProvider>,
  );
}

afterEach(() => localStorage.clear());

describe('AiChatPage with the real form', () => {
  it('locks the composer while the form submits the draft', async () => {
    setup();
    fireEvent.click(await screen.findByRole('tab', { name: /Draft/ }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Review and submit in the form',
      }),
    );
    expect((await screen.findByTestId('full-form')).textContent).toBe('submit');
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    const composer = screen.getByRole('textbox', { name: 'Write a message' });
    expect((composer as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('never swaps the form out while it submits', async () => {
    setup();
    fireEvent.click(await screen.findByRole('tab', { name: /Draft/ }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Review and submit in the form',
      }),
    );
    await screen.findByTestId('full-form');
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'open the form' }));
    fireEvent.click(screen.getByRole('tab', { name: /Draft/ }));
    expect(screen.getByTestId('full-form').textContent).toBe('submit');
  });

  it('keeps an unrecorded form submission across a reload', async () => {
    localStorage.setItem(
      'platform-ai-unrecorded:c-1',
      JSON.stringify({
        taskId: 'task-0001-abcd',
        templateRef: secretDraft.templateRef,
        submittedAt: '2026-12-23T00:00:00.000Z',
        unrecorded: true,
      }),
    );
    setup();
    fireEvent.click(await screen.findByRole('tab', { name: /Draft/ }));
    await screen.findByText(/the assistant could not record it/);
    const composer = screen.queryByRole('textbox', { name: 'Write a message' });
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Write a message',
        }) as HTMLTextAreaElement
      ).disabled,
    ).toBe(true);
    expect(composer).toBeNull();
  });
});
