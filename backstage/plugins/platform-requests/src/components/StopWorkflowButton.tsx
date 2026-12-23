import { useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  Button,
  Dialog,
  Field,
  InlineError,
  Textarea,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { mayStopWorkflow } from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';

/**
 * Abandon the whole run.
 *
 * Distinct from the per-step *Refuse and stop* in the suspend panel, which asks
 * the step's own question. This one asks the request's: an admin, the owning
 * team, or whoever filed it. Argo cannot stop a single node either way — `/stop`
 * ends the workflow — so the two controls are the same call, told apart by
 * whether a `nodeId` goes with it.
 */
export function StopWorkflowButton({
  requestId,
  isAdmin,
  groups,
  actor,
  requester,
  ownerGroup,
  onStopped,
}: {
  requestId: number;
  /** Viewer is in one of `platform.rbac.adminGroups`. */
  isAdmin: boolean;
  /** The viewer's own group entityRefs. */
  groups: string[];
  /** The viewer's own short id, as the router records a requester. */
  actor: string;
  /** Who filed the request. */
  requester: string;
  /** The request's owning service team, if it has one. */
  ownerGroup?: string;
  onStopped: () => void;
}) {
  const { t } = usePlutoLanguage();
  const api = useApi(requestsApiRef);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const gate = mayStopWorkflow({
    isAdmin,
    groups,
    actor,
    ownerGroup,
    requester,
  });
  if (!gate.allowed) return null;

  const close = () => {
    if (busy) return;
    setOpen(false);
    setNote('');
    setError(undefined);
  };

  const stop = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api.stop(requestId, note || undefined);
      setOpen(false);
      setNote('');
      onStopped();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* sc-btn-danger colours it on hover only: at rest it is one control among
          several beside the graph, and a permanently red button in a toolbar
          reads as an error state rather than as an action. */}
      <Button
        variant="outline"
        size="sm"
        className="sc-btn-danger"
        disabled={busy}
        onClick={() => {
          setNote('');
          setError(undefined);
          setOpen(true);
        }}
      >
        {t('Stop workflow')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        disableClose={busy}
        title={t('Stop this workflow?')}
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={close}>
              {t('Cancel')}
            </Button>
            <Button variant="destructive" disabled={busy} onClick={stop}>
              {busy ? t('Working…') : t('Stop workflow')}
            </Button>
          </>
        }
      >
        <p style={{ marginTop: 0 }}>
          {t(
            'This ends the run rather than any one step. The workflow’s own exit handlers still run, so what it already created is cleaned up, and the request lands in FAILED.',
          )}
        </p>
        <Field label={t('Reason (optional)')}>
          {({ id }) => (
            <Textarea
              id={id}
              rows={2}
              placeholder={t('Reason (optional)')}
              value={note}
              disabled={busy}
              onChange={e => setNote(e.target.value)}
            />
          )}
        </Field>
        {error && <InlineError>{error}</InlineError>}
      </Dialog>
    </>
  );
}
