import { createElement, isValidElement, useEffect, useState } from 'react';
import {
  configApiRef,
  oauthRequestApiRef,
  PendingOAuthRequest,
  useApi,
} from '@backstage/core-plugin-api';
import { Button, Dialog, InlineError } from './components';
import { usePlutoLanguage } from './language';

function errorMessageOf(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}

function renderProviderIcon(icon: PendingOAuthRequest['provider']['icon']) {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  if (typeof icon === 'function') {
    return createElement(icon, { fontSize: 'medium' });
  }
  return null;
}

function OAuthRequestItem({
  request,
  busy,
  active,
  initialFocus,
  appTitle,
  onStart,
  onFinish,
}: {
  request: PendingOAuthRequest;
  busy: boolean;
  active: boolean;
  initialFocus: boolean;
  appTitle: string;
  onStart: () => void;
  onFinish: () => void;
}) {
  const { t } = usePlutoLanguage();
  const [error, setError] = useState<string | undefined>();

  const handleContinue = async () => {
    setError(undefined);
    onStart();
    try {
      await request.trigger();
    } catch (e) {
      setError(errorMessageOf(e, t('Authentication failed.')));
    } finally {
      onFinish();
    }
  };

  const iconElement = renderProviderIcon(request.provider.icon);
  const message =
    request.provider.message ??
    t('Sign-in to allow {appTitle} access to {provider} APIs and identities.', {
      appTitle,
      provider: request.provider.title,
    });

  return (
    <li className="sc-oauth-item" aria-busy={active || undefined}>
      {iconElement && (
        <span className="sc-oauth-icon" aria-hidden="true">
          {iconElement}
        </span>
      )}
      <div className="sc-oauth-copy">
        <div className="sc-oauth-provider">
          <bdi dir="auto">{request.provider.title}</bdi>
        </div>
        {message && <p className="sc-oauth-message">{message}</p>}
        {error && <InlineError>{error}</InlineError>}
      </div>
      <div className="sc-oauth-action">
        <Button
          variant="primary"
          disabled={busy}
          onClick={handleContinue}
          data-autofocus={initialFocus ? '' : undefined}
        >
          {active ? t('Logging in…') : t('Log in')}
        </Button>
      </div>
    </li>
  );
}

/**
 * Pluto replacement for Backstage's built-in `OAuthRequestDialog`
 * (`app-root-element:app/oauth-request-dialog`).
 *
 * Renders inside the shared Pluto {@link Dialog} primitive so layout,
 * typography, RTL mirroring, and the user's selected color scheme & light/dark
 * register stay consistent with the rest of the application, and collapses the
 * provider icon slot when a provider supplies no icon (e.g. `icon: () => null`).
 */
export function PlutoOAuthRequestDialog() {
  const oauthRequestApi = useApi(oauthRequestApiRef);
  const configApi = useApi(configApiRef);
  const { t } = usePlutoLanguage();
  const [requests, setRequests] = useState<PendingOAuthRequest[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  useEffect(() => {
    const subscription = oauthRequestApi
      .authRequest$()
      .subscribe(nextRequests => {
        setRequests(nextRequests);
        if (nextRequests.length === 0) {
          setActiveKey(null);
        }
      });
    return () => subscription.unsubscribe();
  }, [oauthRequestApi]);

  const busy = activeKey !== null;
  const authRedirect =
    configApi.getOptionalBoolean('enableExperimentalRedirectFlow') ?? false;
  const appTitle = configApi.getOptionalString('app.title') ?? 'Platform';

  const handleRejectAll = () => {
    if (busy) return;
    requests.forEach(request => request.reject());
  };

  return (
    <Dialog
      open={requests.length > 0}
      onClose={handleRejectAll}
      title={t('Login Required')}
      size="md"
      disableClose={busy}
      footer={
        <Button variant="outline" disabled={busy} onClick={handleRejectAll}>
          {t('Reject All')}
        </Button>
      }
    >
      {authRedirect && (
        <p className="sc-oauth-redirect-note">
          {t('This will trigger a redirect to the login page.')}
        </p>
      )}
      <ul className="sc-oauth-list">
        {requests.map((request, index) => {
          const itemKey = `${request.provider.title}-${index}`;
          return (
            <OAuthRequestItem
              key={itemKey}
              request={request}
              busy={busy}
              active={activeKey === itemKey}
              initialFocus={index === 0}
              appTitle={appTitle}
              onStart={() => setActiveKey(itemKey)}
              onFinish={() =>
                setActiveKey(current => (current === itemKey ? null : current))
              }
            />
          );
        })}
      </ul>
    </Dialog>
  );
}
