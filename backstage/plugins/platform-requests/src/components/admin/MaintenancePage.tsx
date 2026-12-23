import { useState } from 'react';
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
  InlineError,
  useIsAdmin,
  useMaintenance,
  usePlatformDataRevision,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { AdminChrome } from './AdminChrome';

/**
 * Admin settings › Maintenance: the switch for `PUT /maintenance`, which
 * `useMaintenance`/`MaintenanceGate` read. Moved here from Settings so every
 * admin tool sits under Admin settings.
 *
 * Non-admins get a short note instead of the toggle. That's decluttering,
 * not the access check — the backend 403s a non-admin PUT regardless
 * (router.ts), so hiding the button here can't be the real gate.
 */
export function MaintenancePage() {
  const { t } = usePlutoLanguage();
  const isAdmin = useIsAdmin();
  const maintenance = useMaintenance();
  const dataRevision = usePlatformDataRevision();
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  // Overrides what useMaintenance() last reported once we have a fresher
  // answer from our own PUT's response body.
  const [override, setOverride] = useState<{
    enabled: boolean;
    revision: number;
  }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const known =
    override?.revision === dataRevision ? override.enabled : maintenance;
  let statusLabel = t('Loading…');
  if (known !== undefined) statusLabel = known ? t('On') : t('Off');

  const toggle = async () => {
    setSaving(true);
    setError(false);
    try {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/maintenance`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !known }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as { enabled: boolean };
      setOverride({ enabled: body.enabled, revision: dataRevision });
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminChrome title="Maintenance mode">
      <Card>
        <CardHeader
          title={t('Maintenance mode')}
          description={t('Pauses new requests for everyone but admins.')}
        />
        <CardBody>
          {/* Same rule ResourceActionsCard uses: undefined (still loading)
              behaves like non-admin, so this can only flash the note, never
              the toggle, for someone who turns out not to be one. */}
          {!isAdmin ? (
            <p className="sc-muted">{t('Platform admins only.')}</p>
          ) : (
            <>
              <div className="sc-row" style={{ marginBottom: 12 }}>
                <Badge
                  tone={
                    known === undefined
                      ? 'muted'
                      : known
                        ? 'warning'
                        : 'success'
                  }
                >
                  {statusLabel}
                </Badge>
              </div>
              <Button onClick={toggle} disabled={saving || known === undefined}>
                {saving
                  ? t('Working…')
                  : t(known ? 'Turn off maintenance' : 'Turn on maintenance')}
              </Button>
              {error && (
                <InlineError>
                  {t('Could not update maintenance mode. Try again.')}
                </InlineError>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </AdminChrome>
  );
}
// platform-ai-v291-live-ui-sync
