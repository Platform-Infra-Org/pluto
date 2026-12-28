import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { MockConfigApi, TestApiProvider } from '@backstage/test-utils';
import { AiChatPage } from './AiChatPage';
import type { RequestDraft } from './types';

/** The first reply whose path ending matches, else {}. */
const byPath = (path: string, routes: [string, unknown][]) =>
  routes.find(([end]) => path.endsWith(end))?.[1] ?? {};

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));
// The real form is DraftFullForm's own test; here only who it locks out.
jest.mock('./DraftFullForm', () => ({
  DraftFullForm: ({
    mode,
    onBusy,
    onSubmitted,
  }: {
    mode: string;
    onBusy: (busy: boolean) => void;
    onSubmitted: (r: object) => void;
  }) => {
    // Submitting: the form says it is busy from the start.
    require('react').useEffect(() => onBusy(mode === 'submit'), [mode, onBusy]);
    return (
      <>
        <p data-testid="full-form">{mode}</p>
        <button
          type="button"
          onClick={() =>
            onSubmitted({ taskId: 'task-9', templateRef: 'template:default/x' })
          }
        >
          fake form submit
        </button>
      </>
    );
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
    const body = byPath(path, [
      ['/capabilities', { submissionEnabled: true }],
      [
        '/conversations/c-1',
        { transcript: [], draft: secretDraft, submission: null },
      ],
      ['/conversations', { conversations: [] }],
    ]);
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
  it('goes back to the chat after a submit', async () => {
    setup();
    fireEvent.click(await screen.findByRole('tab', { name: /Draft/ }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Review and submit in the form',
      }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'fake form submit' }),
    );
    expect(
      (await screen.findByRole('tab', { name: /Chat/ })).getAttribute(
        'aria-selected',
      ),
    ).toBe('true');
    expect(
      await screen.findByRole('region', { name: 'Submitted request' }),
    ).toBeTruthy();
  });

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

  it('keeps an unrecorded form submission across a reload, and the chat open', async () => {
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
    ).toBe(false);
    expect(composer).toBeNull();
  });
});

describe('AiChatPage after Add to draft', () => {
  const field = (path: string, title: string, state: 'missing' | 'filled') => ({
    path,
    page: 0,
    title,
    kind: 'text' as const,
    state,
  });
  const draftWith = (nameState: 'missing' | 'filled'): RequestDraft => ({
    ...secretDraft,
    values: nameState === 'filled' ? { name: 'vm-1' } : {},
    fields: [field('name', 'Name', nameState), field('os', 'OS', 'missing')],
    readyForReview: false,
    needsBrowserSubmit: false,
  });

  it('moves on to the next missing field without another message', async () => {
    localStorage.setItem('platform-ai-conversation', 'c-1');
    const ask = {
      templateRef: secretDraft.templateRef,
      fields: [
        { ...field('name', 'Name', 'missing'), required: true, dependsOn: [] },
      ],
    };
    const fetch = jest.fn(async (input: string) => {
      const path = new URL(input).pathname;
      const body = byPath(path, [
        ['/draft/edit', { draft: draftWith('filled') }],
        [
          '/conversations/c-1',
          {
            transcript: [{ role: 'assistant', content: 'Name it', ask }],
            draft: draftWith('missing'),
            submission: null,
          },
        ],
        ['/conversations', { conversations: [] }],
      ]);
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
    fireEvent.change(
      (await screen.findAllByRole('textbox', { name: 'Name' }))[0],
      {
        target: { value: 'vm-1' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add to draft' }));
    // GuidedNextStep (mocked above) takes over with the next missing field.
    expect(
      await screen.findByRole('button', { name: 'open the form' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add to draft' })).toBeNull();
  });
});

describe('AiChatPage after a submission', () => {
  it('keeps the same conversation going, closes the draft and shows the status', async () => {
    localStorage.setItem('platform-ai-conversation', 'c-1');
    const receipt = {
      taskId: 'task-1',
      templateRef: secretDraft.templateRef,
      submittedAt: '2026-12-24T00:00:00.000Z',
    };
    const bodies: any[] = [];
    const fetch = jest.fn(async (input: string, init?: RequestInit) => {
      const path = new URL(input).pathname;
      if (path.endsWith('/chat/stream')) {
        bodies.push(JSON.parse(String(init?.body)));
        const line = JSON.stringify({
          type: 'result',
          payload: {
            reply: 'Sure, what next?',
            sessionId: 'c-1',
            toolsUsed: [],
            draft: null,
          },
        });
        return new Response(`${line}\n`);
      }
      const body = byPath(path, [
        [
          '/conversations/c-1',
          {
            transcript: [{ role: 'assistant', content: 'Ready to submit' }],
            draft: secretDraft,
            submission: receipt,
            submitted: true,
          },
        ],
        ['/conversations', { conversations: [] }],
      ]);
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
    // The live status shows in the chat right after the submit.
    expect(
      await screen.findByRole('region', { name: 'Submitted request' }),
    ).toBeTruthy();
    const composer = (await screen.findByRole('textbox', {
      name: 'Write a message',
    })) as HTMLTextAreaElement;
    expect(composer.disabled).toBe(false);
    fireEvent.change(composer, { target: { value: 'and a database?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Sure, what next?')).toBeTruthy();
    // Same conversation, and the server is told to close the submitted draft.
    expect(bodies).toEqual([
      expect.objectContaining({ sessionId: 'c-1', closeDraft: true }),
    ]);
    // The status card moved into the thread, where the submit happened.
    expect(
      screen.queryByRole('region', { name: 'Submitted request' }),
    ).toBeNull();
    expect(
      screen.getByText(/was submitted\. Its draft is closed/),
    ).toBeTruthy();
    expect(screen.getAllByLabelText('Request tracking')).toHaveLength(1);
    // Status first, then the new message, then its reply.
    const text = document.body.textContent ?? '';
    const at = (s: string) => text.indexOf(s);
    expect(at('was submitted. Its draft is closed')).toBeLessThan(
      at('and a database?'),
    );
    expect(at('and a database?')).toBeLessThan(at('Sure, what next?'));
  });
});

it('shows a tab per draft and opens the one picked', async () => {
  localStorage.setItem('platform-ai-conversation', 'c-1');
  const tabs = (active: number) =>
    [1, 2].map(slot => ({
      slot,
      title: 'Linux machine',
      ready: false,
      active: slot === active,
    }));
  const fetch = jest.fn(async (input: string, _init?: RequestInit) => {
    const path = new URL(input).pathname;
    const body = byPath(path, [
      ['/capabilities', { submissionEnabled: true }],
      [
        '/conversations/c-1',
        {
          transcript: [],
          draft: secretDraft,
          drafts: tabs(1),
          submission: null,
        },
      ],
      [
        '/draft/switch',
        { draft: { ...secretDraft, title: 'Second' }, drafts: tabs(2) },
      ],
      ['/conversations', { conversations: [] }],
    ]);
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
  fireEvent.click(await screen.findByRole('tab', { name: /^Draft$/ }));
  const second = await screen.findByRole(
    'tab',
    { name: 'Draft 2' },
    { timeout: 4000 },
  );
  expect(second.getAttribute('aria-selected')).toBe('false');
  fireEvent.click(second);
  await waitFor(
    () =>
      expect(
        screen
          .getByRole('tab', { name: /^Draft 2/ })
          .getAttribute('aria-selected'),
      ).toBe('true'),
    { timeout: 4000 },
  );
  const switched = fetch.mock.calls.find(([u]) =>
    String(u).endsWith('/draft/switch'),
  );
  expect(JSON.parse(String(switched?.[1]?.body))).toMatchObject({
    sessionId: 'c-1',
    slot: 2,
  });
});

describe('AiChatPage reading a reply', () => {
  it('shows a reply whose last line has no newline', async () => {
    localStorage.removeItem('platform-ai-conversation');
    const fetch = jest.fn(async (input: string) => {
      const path = new URL(input).pathname;
      if (path.endsWith('/chat/stream'))
        return new Response(
          JSON.stringify({
            type: 'result',
            payload: {
              reply: 'No newline here',
              sessionId: 'c-9',
              toolsUsed: [],
            },
          }),
        );
      return new Response(
        JSON.stringify(
          path.endsWith('/conversations') ? { conversations: [] } : {},
        ),
      );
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
    const composer = await screen.findByRole('textbox', {
      name: 'Write a message',
    });
    fireEvent.change(composer, { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('No newline here')).toBeTruthy();
  });
});
