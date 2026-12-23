import { useAiLanguage } from './language';
import { useCallback, useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  Page,
  Card,
  CardHeader,
  CardBody,
  Button,
  Badge,
  useIsAdmin,
} from '@internal/plugin-platform-ui';
import type { ChatAvailability } from './AiChatShell';
import { McpConnectCard } from './McpConnectCard';

/** The SAME admin-group UI guard as Settings > Maintenance. Server checks too. */
export function AiChatSettingsPage() {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef),
    api = useApi(fetchApiRef);
  const isAdmin = useIsAdmin();
  const [status, setStatus] = useState<ChatAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const base = await discovery.getBaseUrl('ai-chat');
      const response = await api.fetch(`${base}/availability`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStatus((await response.json()) as ChatAvailability);
      setError('');
    } catch {
      setError(
        copy(
          'Could not read chat availability.',
          'לא ניתן לקרוא את מצב הצ׳אט.',
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [api, discovery]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const toggle = async () => {
    if (saving || !status || !isAdmin || !status.canManage) return;
    setSaving(true);
    setError('');
    try {
      const base = await discovery.getBaseUrl('ai-chat');
      const response = await api.fetch(`${base}/availability`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !status.enabled }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStatus((await response.json()) as ChatAvailability);
      window.dispatchEvent(new Event('platform-ai-availability-changed'));
    } catch {
      setError(
        copy(
          'Update failed. Check permissions or server connectivity.',
          'העדכון נכשל. בדוק הרשאות או חיבור לשרת.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <Page>
      <Card>
        <CardHeader
          title={copy('Platform AI assistant', 'עוזר ה־AI של הפלטפורמה')}
          description={copy(
            'Turn the floating chat on or off for all users.',
            'הפעלה או כיבוי של הצ׳אט הצף לכל המשתמשים.',
          )}
        />
        <CardBody>
          {loading ? (
            <p className="sc-muted">{copy('Loading…', 'בטעינה…')}</p>
          ) : (
            <>
              <div
                className="sc-row"
                style={{ marginBottom: 'var(--sc-space-4)' }}
              >
                <Badge tone={status?.enabled ? 'success' : 'warning'}>
                  {status?.enabled ? copy('On', 'פעיל') : copy('Off', 'כבוי')}
                </Badge>
              </div>
              {!isAdmin || !status?.canManage ? (
                <p className="sc-muted">
                  {copy(
                    'Platform admins only, with the same permissions as maintenance mode.',
                    'למנהלי פלטפורמה בלבד, באותן הרשאות כמו מצב תחזוקה.',
                  )}
                </p>
              ) : (
                <>
                  <Button
                    onClick={() => void toggle()}
                    disabled={saving || !status || !status.configured}
                  >
                    {status?.enabled
                      ? copy('Turn off AI Chat', 'כיבוי צ׳אט AI')
                      : copy('Turn on AI Chat', 'הפעלת צ׳אט AI')}
                  </Button>
                  {status && !status.configured && (
                    <p
                      className="sc-muted"
                      style={{ marginTop: 'var(--sc-space-4)' }}
                    >
                      {copy(
                        'No model is configured on the backend. Set aiChat.model (url and name) first.',
                        'לא הוגדר מודל בשרת. יש להגדיר קודם את aiChat.model (url ו־name).',
                      )}
                    </p>
                  )}
                </>
              )}
            </>
          )}
          {error && (
            <p
              role="alert"
              className="sc-muted"
              style={{ marginTop: 'var(--sc-space-4)' }}
            >
              {error}
            </p>
          )}
          <p className="sc-muted" style={{ marginTop: 'var(--sc-space-4)' }}>
            {copy(
              'Off hides the floating button for everyone and blocks chat, draft editing, review and submission on the backend. Requests already submitted are not canceled.',
              'כיבוי מסתיר את הכפתור הצף לכולם וחוסם בשרת צ׳אט, עריכת טיוטות, סקירה והגשה. בקשות שכבר הוגשו אינן מבוטלות.',
            )}
          </p>
        </CardBody>
      </Card>
      <McpConnectCard />
    </Page>
  );
}
