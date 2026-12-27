import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiProvider } from '@backstage/core-app-api';
import { ConfigReader } from '@backstage/config';
import type { JsonObject } from '@backstage/types';
import {
  configApiRef,
  oauthRequestApiRef,
  PendingOAuthRequest,
} from '@backstage/core-plugin-api';
import { appLanguageApiRef } from '@backstage/frontend-plugin-api';
import { TestApiRegistry } from '@backstage/test-utils';
import { PlutoOAuthRequestDialog } from './OAuthRequestDialog';

function createObservable<T>(initial: T) {
  let current = initial;
  const listeners = new Set<(value: T) => void>();
  return {
    next(value: T) {
      current = value;
      listeners.forEach(listener => listener(value));
    },
    observable: {
      subscribe(
        observer:
          | ((value: T) => void)
          | { next?: (value: T) => void },
      ) {
        const fn = typeof observer === 'function' ? observer : observer.next;
        if (fn) {
          listeners.add(fn);
          fn(current);
        }
        return {
          unsubscribe() {
            if (fn) listeners.delete(fn);
          },
          closed: false,
        };
      },
      [Symbol.observable]() {
        return this;
      },
    },
  };
}

function renderDialog({
  requests = [],
  language = 'en',
  config = { app: { title: 'Platform' } },
}: {
  requests?: PendingOAuthRequest[];
  language?: 'en' | 'he';
  config?: JsonObject;
} = {}) {
  const stream = createObservable<PendingOAuthRequest[]>(requests);
  const languageStream = createObservable({ language });
  const oauthApi = {
    createAuthRequester: jest.fn(),
    authRequest$: () => stream.observable,
  };
  const languageApi = {
    getLanguage: () => ({ language }),
    setLanguage: jest.fn(),
    getAvailableLanguages: () => ({ languages: ['en', 'he'] }),
    language$: () => languageStream.observable,
  };
  const apis = TestApiRegistry.from(
    [oauthRequestApiRef, oauthApi as any],
    [configApiRef, new ConfigReader(config)],
    [appLanguageApiRef, languageApi as any],
  );
  const rendered = render(
    <ApiProvider apis={apis}>
      <PlutoOAuthRequestDialog />
    </ApiProvider>,
  );
  return { ...rendered, stream };
}

describe('PlutoOAuthRequestDialog', () => {
  it('stays hidden when there are no pending auth requests', () => {
    renderDialog({ requests: [] });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders inside Pluto Dialog with semantic h2, no dead icon when icon returns null, and triggers login', async () => {
    let resolveTrigger!: () => void;
    const trigger = jest.fn(
      () =>
        new Promise<void>(resolve => {
          resolveTrigger = resolve;
        }),
    );
    const reject = jest.fn();

    renderDialog({
      requests: [
        {
          provider: {
            id: 'oidc',
            title: 'Keycloak',
            icon: () => null,
          },
          trigger,
          reject,
        },
      ],
    });

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('sc-dialog');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Login Required' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Keycloak')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Sign-in to allow Platform access to Keycloak APIs and identities.',
      ),
    ).toBeInTheDocument();
    // Icon wrapper is empty so CSS `.sc-oauth-icon:empty { display: none }` collapses it.
    const iconSlot = dialog.querySelector('.sc-oauth-icon');
    expect(iconSlot?.childNodes.length ?? 0).toBe(0);

    const loginButton = screen.getByRole('button', { name: 'Log in' });
    const rejectButton = screen.getByRole('button', { name: 'Reject All' });
    expect(loginButton).toHaveClass('sc-btn-primary');
    expect(rejectButton).toHaveClass('sc-btn-outline');

    fireEvent.click(loginButton);
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Logging in…' })).toBeDisabled();
    expect(rejectButton).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: 'Close dialog' }),
    ).toBeDisabled();

    await act(async () => {
      resolveTrigger();
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
    });
  });

  it('shows InlineError when trigger fails and rejects all requests on Reject All or close', async () => {
    const trigger = jest.fn().mockRejectedValue(new Error('Popup blocked'));
    const rejectA = jest.fn();
    const rejectB = jest.fn();

    renderDialog({
      requests: [
        {
          provider: {
            id: 'oidc',
            title: 'Keycloak',
            icon: () => <svg data-testid="kc-icon" />,
          },
          trigger,
          reject: rejectA,
        },
        {
          provider: {
            id: 'github',
            title: 'GitHub',
            message: 'Custom provider message.',
            icon: () => null,
          },
          trigger: jest.fn(),
          reject: rejectB,
        },
      ],
    });

    expect(screen.getByTestId('kc-icon')).toBeInTheDocument();
    expect(screen.getByText('Custom provider message.')).toBeInTheDocument();

    const loginButtons = screen.getAllByRole('button', { name: 'Log in' });
    fireEvent.click(loginButtons[0]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Popup blocked');

    fireEvent.click(screen.getByRole('button', { name: 'Reject All' }));
    expect(rejectA).toHaveBeenCalledTimes(1);
    expect(rejectB).toHaveBeenCalledTimes(1);
  });

  it('renders localized Hebrew copy and optional redirect note', () => {
    renderDialog({
      language: 'he',
      config: {
        app: { title: 'Platform' },
        enableExperimentalRedirectFlow: true,
      },
      requests: [
        {
          provider: {
            id: 'oidc',
            title: 'Keycloak',
            icon: () => null,
          },
          trigger: jest.fn(),
          reject: jest.fn(),
        },
      ],
    });

    expect(
      screen.getByRole('heading', { level: 2, name: 'נדרשת התחברות' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('פעולה זו תעביר לעמוד ההתחברות.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('יש להתחבר כדי לאפשר ל־Platform גישה אל Keycloak.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'התחברות' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'דחיית הכול' }),
    ).toBeInTheDocument();
  });
});
