import { useCallback, useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  usePlutoLanguage,
  useIsAdmin,
} from '@internal/plugin-platform-ui';
import { AdminChrome } from './AdminChrome';

/** What the ai-chat backend's GET/PUT /availability answers. */
type Availability = {
  enabled: boolean;
  configured: boolean;
  canManage?: boolean;
};

/**
 * Admin settings › AI assistant: the switch for the ai-chat backend's
 * `PUT /availability`, next to Maintenance mode. It talks to that backend
 * over HTTP rather than importing the chat plugin, so either plugin can be
 * left out of the app. The backend refuses a non-admin PUT regardless.
 */
export function AiChatAdminPage() {
  const { t } = usePlutoLanguage();
  const isAdmin = useIsAdmin();
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [status, setStatus] = useState<Availability | null>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const call = useCallback(
    async (init?: RequestInit) => {
      const base = await discovery.getBaseUrl('ai-chat');
      const res = await fetchApi.fetch(`${base}/availability`, {
        cache: 'no-store',
        ...init,
      });
      if (!res.ok) throw new Error(`${res.status}`);
      return (await res.json()) as Availability;
    },
    [discovery, fetchApi],
  );

  useEffect(() => {
    call().then(setStatus, () => {
      setStatus(null);
      setError(t('Could not read the assistant status.'));
    });
  }, [call, t]);

  const toggle = async () => {
    if (!status) return;
    setSaving(true);
    setError('');
    try {
      setStatus(
        await call({
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !status.enabled }),
        }),
      );
      // The floating chat listens for this and shows or hides itself.
      window.dispatchEvent(new Event('platform-ai-availability-changed'));
    } catch {
      setError(t('Could not update the assistant. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  let label = t('Loading…');
  if (status) label = status.enabled ? t('On') : t('Off');

  return (
    <AdminChrome title="AI assistant">
      <Card>
        <CardHeader
          title={t('AI assistant')}
          description={t('Turns the floating chat on or off for everyone.')}
        />
        <CardBody>
          {!isAdmin || status?.canManage === false ? (
            <p className="sc-muted">{t('Platform admins only.')}</p>
          ) : (
            <>
              <div className="sc-row" style={{ marginBottom: 12 }}>
                <Badge tone={status?.enabled ? 'success' : 'warning'}>
                  {label}
                </Badge>
              </div>
              <Button
                onClick={toggle}
                disabled={saving || !status || !status.configured}
              >
                {status?.enabled
                  ? t('Turn off the assistant')
                  : t('Turn on the assistant')}
              </Button>
              {status && !status.configured && (
                <p className="sc-muted" style={{ marginTop: 12 }}>
                  {t(
                    'No model is configured on the backend. Set aiChat.model (url and name) first.',
                  )}
                </p>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="sc-muted" style={{ marginTop: 12 }}>
              {error}
            </p>
          )}
          <p className="sc-muted" style={{ marginTop: 12 }}>
            {t(
              'Off hides the chat for everyone and blocks chatting, draft editing and submitting on the backend. Saved conversations and requests already submitted are kept.',
            )}
          </p>
        </CardBody>
      </Card>
    </AdminChrome>
  );
}
