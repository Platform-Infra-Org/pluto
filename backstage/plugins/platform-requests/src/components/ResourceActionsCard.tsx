import { useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { Link } from '@backstage/core-components';
import { useEntity } from '@backstage/plugin-catalog-react';
import {
  Card,
  CardHeader,
  CardBody,
  Button,
  Dialog,
  JsonTree,
  JsonEditTree,
  leavesOf,
  mergeDeepEdits,
  pathKey,
  useMaintenance,
  useIsAdmin,
  usePlutoLanguage,
  type Leaf,
} from '@internal/plugin-platform-ui';
import { requestsApiRef } from '../api';

// `RequestsClient.create` throws `Error('${status}: ${body}')` on a non-ok
// response (see `api.ts`'s `json()`). The pre-flight `blocked` check above is
// only ever an optimisation — this is the actual source of truth, since it
// reads the response the backend just sent for *this* request, not a flag
// fetched once whenever the page happened to load.
function isMaintenance503(e: unknown): boolean {
  return e instanceof Error && e.message.startsWith('503');
}

/**
 * Entity card (Resource pages): raise an edit/delete request for the current
 * catalog resource, right where it lives. Both go through the approval flow —
 * on approval an Argo workflow applies the change to the catalog repo.
 */
export function ResourceActionsCard() {
  const { isHebrew, t } = usePlutoLanguage();
  const { entity } = useEntity();
  const requests = useApi(requestsApiRef);
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [original, setOriginal] = useState<Record<string, unknown>>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  // Every scalar in the document, at any depth, in document order. Held in
  // state rather than recomputed so the merge writes back against exactly the
  // shape the form was built from.
  const [leaves, setLeaves] = useState<Leaf[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<number>();
  const [maint, setMaint] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [loadingAction, setLoadingAction] = useState<'edit' | 'delete'>();

  const maintenance = useMaintenance();
  const isAdmin = useIsAdmin();
  // Same rule as MaintenanceGate: undefined (still loading) behaves like
  // non-admin, so nothing is submitted into the 503 while identity resolves.
  // This is only ever a pre-flight optimisation to skip a pointless round
  // trip — `useMaintenance` fetches once on mount and never refetches, so a
  // page left open across someone else flipping the switch would have a
  // stale `false` here. The backend's actual 503 (caught below, in
  // `submitEdit`/`submitDelete`) is what the dialog really depends on.
  const blocked = Boolean(maintenance) && !isAdmin;

  const type = (entity.spec?.type as string) ?? 'resource';
  const name = entity.metadata.name;

  // Load the resource's full data and offer every scalar for editing, however
  // deep. `original` is kept so submit merges over the whole document rather
  // than replacing it with what the form showed.
  const openEdit = async () => {
    if (loadingAction) return;
    setActionError(undefined);
    setLoadingAction('edit');
    let data: Record<string, unknown>;
    try {
      data = await requests.getResourceData(name);
    } catch {
      setActionError(
        t('Could not load resource data. Check your connection and try again.'),
      );
      return;
    } finally {
      setLoadingAction(undefined);
    }
    const ls = leavesOf(data);
    setOriginal(data);
    setLeaves(ls);
    setFields(Object.fromEntries(ls.map(l => [pathKey(l.path), l.value])));
    setErrors({});
    setEdit(true);
  };

  const openDelete = async () => {
    if (loadingAction) return;
    setActionError(undefined);
    setLoadingAction('delete');
    try {
      const data = await requests.getResourceData(name);
      setOriginal(data);
      setDel(true);
    } catch {
      setActionError(
        t('Could not load resource data. Check your connection and try again.'),
      );
    } finally {
      setLoadingAction(undefined);
    }
  };

  const submitEdit = async () => {
    if (busy) return;
    setActionError(undefined);
    if (blocked) {
      setEdit(false);
      setMaint(true);
      return;
    }
    const { data, errors: problems } = mergeDeepEdits(original, leaves, fields);
    if (Object.keys(problems).length) {
      setErrors(problems);
      return;
    }
    setBusy(true);
    try {
      const req = await requests.create({
        kind: 'UPDATE',
        resourceType: type,
        resourceName: name,
        params: data,
      });
      setEdit(false);
      setNotice(req.id);
    } catch (e) {
      if (isMaintenance503(e)) {
        setEdit(false);
        setMaint(true);
      } else {
        setActionError(
          t('Request could not be sent. Check your connection and try again.'),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const submitDelete = async () => {
    if (busy) return;
    setActionError(undefined);
    if (blocked) {
      setDel(false);
      setMaint(true);
      return;
    }
    setBusy(true);
    try {
      const req = await requests.create({
        kind: 'DELETE',
        resourceType: type,
        resourceName: name,
        params: {},
      });
      setDel(false);
      setNotice(req.id);
    } catch (e) {
      if (isMaintenance503(e)) {
        setDel(false);
        setMaint(true);
      } else {
        setActionError(
          t('Request could not be sent. Check your connection and try again.'),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="sc">
      <CardHeader
        title={t('Manage resource')}
        description={t('Changes go through approval, then an Argo workflow.')}
      />
      <CardBody>
        {actionError && !edit && !del && (
          <div
            className="sc-notice sc-notice-fail"
            role="alert"
            style={{ marginBottom: 'var(--sc-space-4)' }}
          >
            {actionError}
          </div>
        )}
        {notice && (
          <div style={{ marginBottom: 'var(--sc-space-4)' }}>
            {isHebrew ? (
              <>
                הבקשה נוצרה —{' '}
                <Link to={`/requests/${notice}`} className="sc-link">
                  <bdi dir="ltr" translate="no">
                    #{notice}
                  </bdi>
                </Link>{' '}
                (ממתינה לאישור).
              </>
            ) : (
              <>
                Request created —{' '}
                <Link to={`/requests/${notice}`} className="sc-link">
                  #{notice}
                </Link>{' '}
                (pending approval).
              </>
            )}
          </div>
        )}
        <div className="sc-row">
          <Button
            size="sm"
            variant="outline"
            disabled={Boolean(loadingAction)}
            onClick={openEdit}
          >
            {loadingAction === 'edit' ? t('Loading…') : t('Edit')}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={Boolean(loadingAction)}
            onClick={openDelete}
          >
            {loadingAction === 'delete' ? t('Loading…') : t('Delete')}
          </Button>
        </div>
      </CardBody>

      <Dialog
        open={edit}
        size="lg"
        disableClose={busy}
        onClose={() => !busy && setEdit(false)}
        title={isHebrew ? `עריכת ${name}` : `Edit ${name}`}
        footer={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setEdit(false)}
            >
              {t('Cancel')}
            </Button>
            <Button disabled={busy} onClick={submitEdit}>
              {t(busy ? 'Submitting…' : 'Request update')}
            </Button>
          </>
        }
      >
        {actionError && (
          <div
            className="sc-notice sc-notice-fail"
            role="alert"
            style={{ marginBottom: 'var(--sc-space-4)' }}
          >
            {actionError}
          </div>
        )}
        <JsonEditTree
          data={original}
          leaves={leaves}
          fields={fields}
          errors={errors}
          onChange={(k, v) => {
            setFields(f => ({ ...f, [k]: v }));
            setErrors(prev => {
              if (!(k in prev)) return prev;
              const next = { ...prev };
              delete next[k];
              return next;
            });
          }}
        />
        {leaves.length === 0 && (
          <div className="sc-muted">
            {t('This resource has no data to edit.')}
          </div>
        )}
      </Dialog>

      <Dialog
        open={del}
        size="lg"
        disableClose={busy}
        onClose={() => !busy && setDel(false)}
        title={isHebrew ? `למחוק את ${name}?` : `Delete ${name}?`}
        footer={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDel(false)}
            >
              {t('Cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={submitDelete}
            >
              {t(busy ? 'Submitting…' : 'Request delete')}
            </Button>
          </>
        }
      >
        {actionError && (
          <div
            className="sc-notice sc-notice-fail"
            role="alert"
            style={{ marginBottom: 'var(--sc-space-4)' }}
          >
            {actionError}
          </div>
        )}
        {Object.keys(original).length > 0 && (
          <>
            <div
              className="sc-muted"
              style={{ marginBottom: 'var(--sc-space-2)' }}
            >
              {t("This resource's data:")}
            </div>
            <JsonTree data={original} />
          </>
        )}
        <div className="sc-muted">
          {t(
            'This raises a delete request for approval. On approval the workflow runs and the resource is removed from the catalog.',
          )}
        </div>
      </Dialog>

      <Dialog
        open={maint}
        onClose={() => setMaint(false)}
        title={t('Maintenance')}
        footer={<Button onClick={() => setMaint(false)}>{t('Close')}</Button>}
      >
        {/* Same copy as MaintenancePage — the two surfaces must agree. */}
        <p className="sc-muted">
          {t(
            'New requests are paused while the platform is being worked on. Anything already filed is unaffected.',
          )}
        </p>
      </Dialog>
    </Card>
  );
}
