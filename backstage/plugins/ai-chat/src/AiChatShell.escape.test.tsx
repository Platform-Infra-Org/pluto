import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { MockConfigApi, TestApiProvider } from '@backstage/test-utils';
import { AiChatShell } from './AiChatShell';

jest.mock('./language', () => ({
  useAiLanguage: () => ({ copy: (en: string) => en, isHebrew: false }),
}));
jest.mock('./AiChatPage', () => ({
  AiChatPage: () => (
    <>
      <input aria-label="in the chat" />
      <input
        aria-label="handles Escape itself"
        onKeyDown={e => e.preventDefault()}
      />
    </>
  ),
}));

async function openChat() {
  sessionStorage.setItem('platform-ai-open', '1');
  render(
    <TestApiProvider
      apis={[
        [
          fetchApiRef,
          {
            fetch: async () =>
              new Response(JSON.stringify({ enabled: true })),
          } as any,
        ],
        [configApiRef, new MockConfigApi({})],
        [discoveryApiRef, { getBaseUrl: async () => 'http://localhost/ai' }],
      ]}
    >
      <input aria-label="on the page" />
      <AiChatShell />
    </TestApiProvider>,
  );
  await screen.findByLabelText('in the chat');
}
const isOpen = () => sessionStorage.getItem('platform-ai-open') === '1';

describe('Escape', () => {
  it('closes the chat when pressed in it', async () => {
    await openChat();
    fireEvent.keyDown(screen.getByLabelText('in the chat'), { key: 'Escape' });
    await waitFor(() => expect(isOpen()).toBe(false));
  });

  it('closes the chat when nothing is focused, as right after opening it', async () => {
    await openChat();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(isOpen()).toBe(false));
  });

  it.each(['on the page', 'handles Escape itself'])(
    'leaves the chat open when pressed: %s',
    async label => {
      await openChat();
      fireEvent.keyDown(screen.getByLabelText(label), { key: 'Escape' });
      expect(isOpen()).toBe(true);
    },
  );
});
