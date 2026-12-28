import { CleanupWarning, CleanupRelationships } from './CleanupWarning';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  useApi,
  identityApiRef,
  configApiRef,
} from '@backstage/core-plugin-api';
import { useRouteRefParams } from '@backstage/frontend-plugin-api';
import { Link } from '@backstage/core-components';
import { useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  TermWithInfo,
  Card,
  CardHeader,
  CardBody,
  Button,
  Field,
  Input,
  InlineError,
  Textarea,
  Dialog,
  useTabActivity,
  EmptyState,
  JsonTree,
  GraphDirectionPicker,
  useGraphDirection,
  HOURGLASS,
  GrafanaFrame,
  requestDashboardUrl,
  translateRequestState,
  translateWorkflowPhase,
  usePlutoLanguage,
  usePlatformDataRevision,
  isQuotaEnabled,
} from '@internal/plugin-platform-ui';
import {
  Request,
  mayAccessCleanup,
  isTerminal,
  isDeletable,
  approvalProgress,
  catalogPath,
  actorIdOf,
} from '@internal/plugin-platform-common';
import { RefreshResult, requestsApiRef } from '../api';
import { requestRouteRef } from '../routes';
import { useCatalogNamespace } from '../useCatalogNamespace';
import {
  requestTitle,
  titleOf,
  useResourceTitles,
  useUserDisplayNames,
} from '../useResourceTitles';
import { parseResultRefs } from '../resultRefs';
import { argoWorkflowUrl } from '../argoUrl';
import { WorkflowGraph } from './WorkflowGraph';
import { StopWorkflowButton } from './StopWorkflowButton';
import { SuspendPanel } from './SuspendPanel';
import { ExperienceBar } from './ExperienceBar';
import { RequestCheckpoints } from '@internal/plugin-platform-ui';
import { stateBadge, formatTs } from './RequestsPage';
import { QuotaChange } from './quota/QuotaChange';

/**
 * Approvals as a segmented bar with the count beside it.
 *
 * The count is the point. An RPG never shows a bare HP bar — it shows 23/40 —
 * and that convention is also the accessible one: the number is readable by a
 * screen reader and by anyone who cannot separate a filled cell from an empty
 * one by colour.
 */
function ApprovalProgress({ request }: { request: Request }) {
  const { isHebrew } = usePlutoLanguage();
  const { granted, required } = approvalProgress(request);
  return (
    <div className="sc-approvals">
      <div
        className="sc-approvals-bar"
        role="img"
        aria-label={
          isHebrew
            ? `${granted} מתוך ${required} אישורים`
            : `${granted} of ${required} approvals`
        }
      >
        {Array.from({ length: required }, (_, i) => (
          <span
            key={i}
            className={`sc-approvals-cell${i < granted ? ' filled' : ''}`}
          />
        ))}
      </div>
      <span className="sc-approvals-count">
        {isHebrew ? (
          <>
            <bdi dir="ltr">
              {granted}/{required}
            </bdi>{' '}
            אישורים
          </>
        ) : (
          `${granted}/${required} APPROVALS`
        )}
      </span>
    </div>
  );
}

/**
 * One sentence per outcome of a re-check. The button must say what it found
 * even when it found nothing — a control that returns silently invites a
 * second click.
 */
const RECHECK_SAID: Record<RefreshResult['reason'], string> = {
  'moved-to-in-progress': 'The workflow is running again — tracking it here.',
  'moved-to-awaiting-input': 'The workflow is waiting for an approver again.',
  'moved-to-succeeded': 'The workflow finished successfully.',
  'still-failed': 'The workflow is still failed.',
  'workflow-gone':
    'The workflow no longer exists in Argo — it was cleaned up, so there is nothing left to track.',
  'not-failed': 'Nothing to do — this request is not failed.',
};

export function RequestPage() {
  const { isHebrew, locale, t } = usePlutoLanguage();
  const api = useApi(requestsApiRef);
  const identity = useApi(identityApiRef);
  const config = useApi(configApiRef);
  const quotaEnabled = isQuotaEnabled(config);
  const adminGroups = config.getOptionalStringArray(
    'platform.rbac.adminGroups',
  ) ?? ['group:default/platform-admins'];
  const cleanupEnabled =
    config.getOptionalBoolean('platform.cleanup.enabled') ?? false;
  const argoUiUrl = config.getOptionalString('platform.argo.uiUrl');
  const namespace = useCatalogNamespace();
  const { id } = useRouteRefParams(requestRouteRef);
  const [request, setRequest] = useState<Request>();
  // Owned here rather than inside the graph, so its control can sit in the card
  // header opposite the title instead of floating above the canvas.
  const [workflowDirection, setWorkflowDirection] = useGraphDirection(
    'platform-workflow-dir',
    'LR',
  );
  const [myGroups, setMyGroups] = useState<string[]>([]);
  // The viewer's own user entityRef. Stopping a run asks whether you filed it,
  // which group membership cannot answer.
  const [me, setMe] = useState<string>('');
  const [manualChoice, setManualChoice] = useState<{
    id: number;
    name: string;
  }>();
  const manualTarget = request?.cleanupTargets?.find(
    target => target.manualState,
  );
  const workflowName =
    manualChoice?.id === Number(id) ? manualChoice?.name ?? '' : '';
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // What the last re-check said, already rendered as a sentence. Kept as text
  // rather than a reason code because it must survive the state moving off
  // FAILED — that is the case where the user most needs to be told why the
  // button just vanished.
  const [recheckSaid, setRecheckSaid] = useState<string>();
  // Deleting is the one irreversible thing this page can do, so it takes two
  // deliberate clicks rather than a modal — the confirmation reads in place,
  // beside the record it is about to destroy.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const [confirmCleanupApproval, setConfirmCleanupApproval] = useState(false);
  const [cleanupReviewConfirmed, setCleanupReviewConfirmed] = useState(false);
  const [cleanupApprovalError, setCleanupApprovalError] = useState<string>();
  const navigate = useNavigate();
  const dataRevision = usePlatformDataRevision();

  // While this request's workflow runs, the tab says so — the page is worth
  // leaving open and coming back to.
  useTabActivity(request?.state === 'IN_PROGRESS');

  const loadSequence = useRef(0);
  const load = useCallback(() => {
    const current = ++loadSequence.current;
    api
      .get(Number(id))
      .then(value => {
        if (current === loadSequence.current) {
          setRequest(value);
          setError(undefined);
        }
      })
      .catch(e => {
        if (current === loadSequence.current) setError(String(e));
      });
  }, [api, id]);
  useEffect(() => {
    load();
    return () => {
      loadSequence.current += 1;
    };
  }, [load, dataRevision]);

  // Poll while the request is still moving. Without this the page is a
  // snapshot from whenever it was opened: a workflow could suspend, be
  // resumed and finish while the badge still said IN_PROGRESS, and anything
  // watching for a state change — the experience bar's level-up — would never
  // see one. Stops as soon as the request settles.
  useEffect(() => {
    if (!request || isTerminal(request.state)) return undefined;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load, request]);

  useEffect(() => {
    identity.getBackstageIdentity().then(i => {
      setMyGroups(i.ownershipEntityRefs);
      // Normalised the same way the router stores it — a raw entityRef would
      // never match and would deny the requester their own Stop button.
      setMe(actorIdOf(i.userEntityRef));
    });
  }, [identity]);

  const decide = async (decision: 'approve' | 'reject') => {
    const isCleanupApprove =
      decision === 'approve' && Boolean(request?.cleanupKey);
    setBusy(true);
    if (isCleanupApprove) setCleanupApprovalError(undefined);
    else setError(undefined);
    try {
      const updated = await (decision === 'approve'
        ? api.approve(Number(id), note || undefined)
        : api.reject(Number(id), note || undefined));
      setRequest(updated);
      if (isCleanupApprove) {
        setConfirmCleanupApproval(false);
      }
      setNote('');
    } catch (e) {
      if (isCleanupApprove) setCleanupApprovalError(String(e));
      else setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const requestCleanup = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setRequest(
        manualTarget
          ? await api.requestCleanup(Number(id), workflowName.trim())
          : await api.requestCleanup(Number(id)),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  // On success the page it is standing on no longer exists, so it leaves for
  // the list rather than re-reading a 404. `busy` is deliberately not cleared
  // on that path — the component is on its way out.
  const remove = async () => {
    setBusy(true);
    setDeleteError(undefined);
    try {
      await api.delete(Number(id));
      navigate('/requests');
    } catch (e) {
      setDeleteError(String(e));
      setConfirmDelete(false);
      setBusy(false);
    }
  };

  // Re-read the workflow in Argo. This never restarts anything: it only asks
  // the backend to look again, for the case where an operator retried the
  // workflow by hand. Setting the returned request updates the badge at once,
  // and if the state moved off FAILED the page's existing poll takes over.
  const recheck = async () => {
    setBusy(true);
    setRecheckSaid(undefined);
    try {
      const res = await api.refresh(Number(id));
      setRequest(res.request);
      const said: string | undefined = RECHECK_SAID[res.reason];
      setRecheckSaid(
        said
          ? t(said)
          : t('The workflow was re-checked ({reason}).', {
              reason: res.reason,
            }),
      );
    } catch (e) {
      setRecheckSaid(
        t('Could not re-check the workflow: {error}', { error: String(e) }),
      );
    } finally {
      setBusy(false);
    }
  };

  // Every catalog name this page shows, resolved to titles in **one** call:
  // the resource(s) the request acts on plus the ref(s) the workflow reported.
  // Above the loading return because it is a hook, and harmless there — an
  // empty list never calls the catalog.
  const resultRefs = parseResultRefs(request?.resultRef);
  const resourceNames =
    request?.resourceNames ?? (request ? [request.resourceName] : []);
  const titles = useResourceTitles([...resourceNames, ...resultRefs]);
  const requesterNames = useUserDisplayNames(
    request ? [request.requester] : [],
  );

  /**
   * A result ref as a link: the catalog entity page for a bare name, the URL
   * itself for anything carrying a scheme. The href is always name-based —
   * only the text becomes the title — and `title` keeps the addressable name
   * one hover away.
   */
  const refLink = (ref: string) =>
    ref.includes('://') ? (
      <Link key={ref} to={ref} className="sc-link">
        <bdi dir="ltr" translate="no">
          {ref}
        </bdi>
      </Link>
    ) : (
      <Link
        key={ref}
        to={catalogPath(namespace, 'resource', ref)}
        className="sc-link"
        title={ref}
      >
        <bdi dir="auto" translate="no">
          {titleOf(ref, titles)}
        </bdi>
      </Link>
    );

  if (!request) {
    return (
      <Page>
        <Link className="sc-link sc-request-back" to="/requests">
          {t('Back to requests')}
        </Link>
        <PageHeader
          title={
            <>
              {t('Request')}{' '}
              <bdi dir="ltr" translate="no">
                #{id}
              </bdi>
            </>
          }
        />
        <div className="sc-muted" dir="auto">
          {error ?? t('Loading…')}
        </div>
      </Page>
    );
  }

  const pending = request.state === 'PENDING_APPROVAL';
  const isCleanupRequest = cleanupEnabled && !!request.cleanupKey;
  const capturedTargets = isCleanupRequest
    ? request.cleanupTargets?.filter(
        target => target.manualState || target.requestJson !== undefined,
      )
    : undefined;
  const approvalTeam = isCleanupRequest
    ? t('Platform admins')
    : request.ownerGroup?.split('/').pop() ?? t('— (admin only)');
  const pendingHint = isCleanupRequest
    ? t('Cleanup requires platform admin approval.')
    : t('Waiting on the owning service team or an admin.');
  // Undefined whenever the Argo UI is not configured or the request has no
  // workflow yet — both render the name as the plain text it always was.
  const cleanupApproveLabel = isHebrew ? t('Approve DELETE') : 'DELETE';
  const workflowUrl = argoWorkflowUrl(
    argoUiUrl,
    request.workflowNamespace,
    request.workflowName,
  );
  // Only an admin, or a member of the owning service team, may decide it.
  const isAdmin = myGroups.some(g => adminGroups.includes(g));
  const canApprove =
    !request.parentCleanupId &&
    (request.cleanupKey
      ? cleanupEnabled && isAdmin
      : isAdmin ||
        (!!request.ownerGroup && myGroups.includes(request.ownerGroup)));
  const canRequestCleanup =
    pending &&
    cleanupEnabled &&
    !!request.cleanupKey &&
    !request.parentCleanupId &&
    !request.cleanupRequestedAt &&
    (!manualTarget || isAdmin) &&
    mayAccessCleanup(request, myGroups, me, isAdmin);
  const canApproveCleanup =
    pending &&
    cleanupEnabled &&
    !!request.cleanupKey &&
    !!request.cleanupRequestedAt &&
    canApprove;

  return (
    <Page>
      <Link
        className="sc-link sc-request-back"
        to={isCleanupRequest ? '/requests?tab=cleanup' : '/requests'}
      >
        {t('Back to requests')}
      </Link>
      <PageHeader
        title={
          <>
            {t('Request')}{' '}
            <bdi dir="ltr" translate="no">
              #{request.id}
            </bdi>
          </>
        }
        subtitle={
          <>
            {t(request.kind)} ·{' '}
            <bdi dir="auto" translate="no">
              {request.resourceType}/{requestTitle(request, titles)}
            </bdi>
          </>
        }
        actions={
          <div className="sc-request-head-actions">
            {stateBadge(
              request.state,
              request.ownerGroup,
              request.suspendedNodes?.[0]?.approverGroup,
              isCleanupRequest,
              isCleanupRequest && !!request.cleanupRequestedAt,
              false,
              isHebrew,
            )}
            {canRequestCleanup && (
              <Button
                variant="destructive"
                disabled={busy || (!!manualTarget && !workflowName.trim())}
                onClick={requestCleanup}
              >
                {t('Request DELETE')}
              </Button>
            )}
          </div>
        }
      />
      {isCleanupRequest && (
        <>
          {manualTarget && (
            <Card>
              <CardBody>
                {manualTarget.argoSubmit.workflowTemplate && (
                  <strong>
                    DELETE WorkflowTemplate ·{' '}
                    <bdi dir="ltr">
                      {manualTarget.argoSubmit.workflowTemplate}
                    </bdi>
                  </strong>
                )}
                {!manualTarget.argoSubmit.workflowTemplate && (
                  <p>
                    {isHebrew
                      ? 'הערך $ חסר או לא תקין. הבקשה תישאר בהמתנה עד שמנהל מערכת יבחר תבנית מחיקה.'
                      : 'The $ field is missing or invalid. Cleanup stays pending until an admin selects a DELETE workflow.'}
                  </p>
                )}
                {canRequestCleanup && (
                  <details>
                    <summary>
                      {isHebrew ? 'בחירת תבנית מחיקה' : 'Choose a DELETE workflow'}
                    </summary>
                    <Field
                      label={
                        isHebrew
                          ? 'שם תבנית המחיקה ב-Argo'
                          : 'DELETE WorkflowTemplate name'
                      }
                    >
                      {({ id: fieldId }) => (
                        <Input
                          id={fieldId}
                          dir="ltr"
                          required
                          disabled={busy}
                          value={workflowName}
                          onChange={event =>
                            setManualChoice({
                              id: Number(id),
                              name: event.target.value,
                            })
                          }
                        />
                      )}
                    </Field>
                  </details>
                )}
              </CardBody>
            </Card>
          )}
          <CleanupWarning manual={!!manualTarget} />
          <CleanupRelationships request={request} />
        </>
      )}
      {request.state === 'SUCCEEDED' && resultRefs.length > 0 && (
        <div className="sc-notice" style={{ marginBottom: 12 }}>
          {/* One ref reads as a sentence; several need the count up front and
              a list, because the count is what the reader is checking. */}
          {resultRefs.length === 1 ? (
            <>
              {t('Created resource:')} {refLink(resultRefs[0])}
            </>
          ) : (
            <>
              {isHebrew
                ? `✓ נוצרו ${resultRefs.length} משאבים:`
                : `✓ Created ${resultRefs.length} resources:`}
              <ul style={{ margin: '4px 0 0', paddingInlineStart: 16 }}>
                {resultRefs.map(ref => (
                  <li key={ref}>{refLink(ref)}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {/* Gated on the state as well as the message: rows written before the
          store enforced "a succeeded request has no error" are still in the
          database, and this is what stops them rendering without a migration. */}
      {request.state === 'FAILED' && request.error && (
        <div className="sc-notice sc-notice-fail" style={{ marginBottom: 12 }}>
          <strong>{t('Failed:')}</strong> <bdi dir="auto">{request.error}</bdi>
        </div>
      )}
      {/* Rendered while failed, and afterwards for as long as there is an
          outcome to show — a re-check that moved the request would otherwise
          take its own answer off the screen with it. */}
      {(request.state === 'FAILED' || recheckSaid) && (
        <div style={{ marginBottom: 12 }}>
          {/* An internal action never ran a workflow; Argo has nothing to
              re-read, and the backend refuses to look. */}
          {request.state === 'FAILED' && !request.internalAction && (
            <div className="sc-row sc-row-wrap">
              <Button variant="outline" disabled={busy} onClick={recheck}>
                {t('Re-check status')}
              </Button>
              <span className="sc-muted">
                {t(
                  'Re-reads the workflow in Argo. It does not restart anything.',
                )}
              </span>
            </div>
          )}
          {recheckSaid && (
            <div className="sc-muted" style={{ marginTop: 8 }}>
              {t(recheckSaid)}
            </div>
          )}
        </div>
      )}
      <RequestCheckpoints state={request.state} />
      {request.workflowName && (
        <ExperienceBar
          requestId={request.id}
          state={request.state}
          live={!isTerminal(request.state)}
        />
      )}
      <div
        className={`sc-grid sc-request-detail-grid${
          isCleanupRequest ? ' sc-cleanup-request-grid' : ''
        }`}
      >
        <Card>
          <CardHeader title={t('Details')} />
          <CardBody>
            <dl className="sc-kv">
              <dt>{t('State')}</dt>
              <dd title={isHebrew ? request.state : undefined}>
                {isHebrew ? (
                  translateRequestState(request.state, true)
                ) : (
                  <bdi dir="ltr" translate="no">
                    {request.state}
                  </bdi>
                )}
              </dd>
              <dt>{t('Kind')}</dt>
              <dd>{t(request.kind)}</dd>
              <dt>{t('Type')}</dt>
              <dd>
                <bdi dir="ltr" translate="no">
                  {request.resourceType}
                </bdi>
              </dd>
              <dt>{t(request.resourceNames ? 'Resources' : 'Resource')}</dt>
              <dd>
                {request.resourceNames ? (
                  <ul style={{ margin: 0, paddingInlineStart: 16 }}>
                    {/* `title` because the name is the addressable id — it is
                        what appears in Argo logs and tickets, and the title
                        that replaces it here is not. */}
                    {request.resourceNames.map(n => (
                      <li key={n} title={n}>
                        <bdi dir="auto" translate="no">
                          {titleOf(n, titles)}
                        </bdi>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span title={request.resourceName}>
                    <bdi dir="auto" translate="no">
                      {requestTitle(request, titles)}
                    </bdi>
                  </span>
                )}
              </dd>
              <dt>{t(isCleanupRequest ? 'Request source' : 'Requester')}</dt>
              <dd title={isCleanupRequest ? undefined : request.requester}>
                {isCleanupRequest ? (
                  <TermWithInfo term="Cleanup registry" />
                ) : (
                  <bdi dir="auto" translate="no">
                    {requesterNames.get(request.requester) ?? request.requester}
                  </bdi>
                )}
              </dd>
              <dt>{t(isCleanupRequest ? 'Approval team' : 'Owner team')}</dt>
              <dd>
                <bdi dir="auto">{approvalTeam}</bdi>
              </dd>
              <dt>{t('Policy')}</dt>
              <dd>
                <bdi dir="ltr" translate="no">
                  {JSON.stringify(request.policy)}
                </bdi>
              </dd>
              <dt>{t('Workflow')}</dt>
              <dd>
                {workflowUrl ? (
                  <Link to={workflowUrl} className="sc-link">
                    <bdi dir="ltr" translate="no">
                      {request.workflowName}
                    </bdi>
                  </Link>
                ) : (
                  <bdi dir="ltr" translate="no">
                    {request.workflowName || '—'}
                  </bdi>
                )}
              </dd>
              <dt>{t('Phase')}</dt>
              <dd title={isHebrew ? request.workflowPhase : undefined}>
                {request.workflowPhase
                  ? translateWorkflowPhase(request.workflowPhase, isHebrew)
                  : '—'}
              </dd>
              <dt>{t('Created')}</dt>
              <dd>{formatTs(request.createdAt, locale)}</dd>
              <dt>{t('Updated')}</dt>
              <dd>{formatTs(request.updatedAt, locale)}</dd>
              {isCleanupRequest && (
                <>
                  <dt>{t('DELETE payload source')}</dt>
                  <dd>
                    {request.cleanupPayloadHash
                      ? t('Cleanup registry snapshot')
                      : t('Linked Git data (legacy)')}
                  </dd>
                  {request.cleanupOrigin && (
                    <>
                      <dt>{t('Origin workflow')}</dt>
                      <dd>
                        {argoWorkflowUrl(
                          argoUiUrl,
                          request.cleanupOrigin.namespace,
                          request.cleanupOrigin.workflowName,
                        ) ? (
                          <Link
                            className="sc-link"
                            to={
                              argoWorkflowUrl(
                                argoUiUrl,
                                request.cleanupOrigin.namespace,
                                request.cleanupOrigin.workflowName,
                              )!
                            }
                          >
                            <bdi dir="ltr" translate="no">
                              {request.cleanupOrigin.workflowName}
                            </bdi>
                          </Link>
                        ) : (
                          <bdi dir="ltr" translate="no">
                            {request.cleanupOrigin.workflowName}
                          </bdi>
                        )}
                      </dd>
                      <dt>{t('Registry entry')}</dt>
                      <dd>
                        <bdi dir="ltr" translate="no">
                          {request.cleanupRegistryEntry}
                        </bdi>
                      </dd>
                    </>
                  )}
                  <dt>{t('Original CREATE requester (history)')}</dt>
                  <dd>
                    {request.resourceRequester ? (
                      <bdi dir="auto" translate="no">
                        {request.resourceRequester}
                      </bdi>
                    ) : (
                      t('Not linked to an original Pluto CREATE request')
                    )}
                  </dd>
                  <dt>{t('Original CREATE request')}</dt>
                  <dd>
                    {request.sourceRequestId ? (
                      <Link
                        to={`/requests/${request.sourceRequestId}`}
                        className="sc-link"
                      >
                        <bdi dir="ltr" translate="no">
                          #{request.sourceRequestId}
                        </bdi>
                      </Link>
                    ) : (
                      t('Not linked')
                    )}
                  </dd>
                  <dt>{t('Owner / requesting group')}</dt>
                  <dd>
                    {request.cleanupRequestGroup ? (
                      <bdi dir="ltr" translate="no">
                        {request.cleanupRequestGroup}
                      </bdi>
                    ) : (
                      t('Legacy entry — project ownership applies')
                    )}
                  </dd>
                  <dt>{t('Project owners')}</dt>
                  <dd>
                    {request.resourceOwnerRefs?.length ? (
                      <bdi dir="ltr" translate="no">
                        {request.resourceOwnerRefs.join(', ')}
                      </bdi>
                    ) : (
                      t('Not recorded')
                    )}
                  </dd>
                  <dt>{t('DELETE requested by')}</dt>
                  <dd>
                    {request.cleanupRequestedBy ? (
                      <bdi dir="auto" translate="no">
                        {request.cleanupRequestedBy}
                      </bdi>
                    ) : (
                      t('Not requested')
                    )}
                  </dd>
                  {request.cleanupRequestedAt && (
                    <>
                      <dt>{t('DELETE requested at')}</dt>
                      <dd>{formatTs(request.cleanupRequestedAt, locale)}</dd>
                    </>
                  )}
                  <dt>{t('Cleanup registry key')}</dt>
                  <dd>
                    <bdi dir="ltr" translate="no">
                      {request.cleanupKey}
                    </bdi>
                  </dd>
                </>
              )}
              <dt>{t('Params')}</dt>
              <dd id="request-parameters">
                {capturedTargets?.length ? (
                  capturedTargets.map(target => (
                    <div key={target.resourceName}>
                      <bdi dir="ltr" translate="no">
                        {capturedTargets.length > 1 && `${target.resourceName} · `}
                        {request.cleanupOrigin ? 'request-json' : 'state-json'}
                      </bdi>
                      <JsonTree
                        data={
                          target.manualState
                            ? target.manualState.value
                            : target.requestJson
                        }
                      />
                    </div>
                  ))
                ) : (
                  <JsonTree data={request.params} />
                )}
              </dd>
              {/* What the approver is actually authorising: the action runs
                  these params, not `params` above. */}
              {request.internalAction &&
                request.internalAction.name !== 'quota:set' && (
                  <>
                    <dt>{t('Applied on approval')}</dt>
                    <dd>
                      <code dir="ltr">{request.internalAction.name}</code>
                      <JsonTree data={request.internalAction.params} />
                    </dd>
                  </>
                )}
            </dl>
            {quotaEnabled && request.internalAction?.name === 'quota:set' && (
              <QuotaChange request={request} />
            )}
          </CardBody>
        </Card>

        {isCleanupRequest && request.cleanupTargets && (
          <Card>
            <CardHeader
              title={t('Cleanup deletions')}
              description={t(
                'One approval authorizes all root DELETE requests. Each root handles its own children.',
              )}
            />
            <CardBody>
              <div className="sc-table-wrap" id="cleanup-review">
                <table className="sc-table">
                  <thead>
                    <tr>
                      <th>
                        <TermWithInfo term="Root resource" />
                      </th>
                      <th>{t('Type')}</th>
                      <th>{t('DELETE request')}</th>
                      <th>{t('State')}</th>
                      <th>
                        <TermWithInfo term="Payload" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {request.cleanupTargets.map(target => {
                      const child = request.cleanupChildren?.find(
                        row => row.resourceName === target.resourceName,
                      );
                      return (
                        <tr
                          key={target.resourceName}
                          id={`cleanup-target-${encodeURIComponent(
                            target.resourceName,
                          )}`}
                        >
                          <td>
                            <bdi dir="auto" translate="no">
                              {titleOf(target.resourceName, titles)}
                            </bdi>
                          </td>
                          <td>
                            <bdi dir="auto" translate="no">
                              {target.resourceType}
                            </bdi>
                          </td>
                          <td>
                            {child ? (
                              <Link
                                to={`/requests/${child.id}`}
                                className="sc-link"
                              >
                                #{child.id}
                              </Link>
                            ) : (
                              t('Created after approval')
                            )}
                          </td>
                          <td>
                            {child
                              ? stateBadge(
                                  child.state,
                                  child.ownerGroup,
                                  undefined,
                                  false,
                                  true,
                                  false,
                                  isHebrew,
                                )
                              : t('Awaiting cleanup approval')}
                          </td>
                          <td>
                            {target.manualState ||
                            target.requestJson !== undefined ? (
                              <details>
                                <summary>
                                  {t('Review captured payload')}
                                </summary>
                                <JsonTree
                                  data={
                                    target.manualState
                                      ? target.manualState.value
                                      : target.requestJson
                                  }
                                />
                              </details>
                            ) : (
                              t('Linked Git data (legacy)')
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        )}
        {isCleanupRequest && request.parentCleanupId && (
          <Card>
            <CardHeader title={t('Cleanup approval')} />
            <CardBody>
              {t('Authorized by')}{' '}
              <Link
                to={`/requests/${request.parentCleanupId}`}
                className="sc-link"
              >
                {isHebrew ? 'בקשת ניקוי' : 'cleanup'}{' '}
                <bdi dir="ltr" translate="no">
                  #{request.parentCleanupId}
                </bdi>
              </Link>
              . {t('No separate approval is required.')}
            </CardBody>
          </Card>
        )}
        <Card>
          <CardHeader title={t('Approvals')} />
          <CardBody>
            <ApprovalProgress request={request} />
            {request.approvals.length === 0 && (
              <EmptyState
                sprite={HOURGLASS}
                title={t('No decisions')}
                hint={
                  pending ? pendingHint : t('This request was never decided.')
                }
              />
            )}
            {request.approvals.map((a, i) => {
              const decision = a.decision.toUpperCase();
              let decisionLabel: string = a.decision;
              if (isHebrew && decision.startsWith('APPROV'))
                decisionLabel = 'אישור';
              if (isHebrew && decision.startsWith('REJECT'))
                decisionLabel = 'דחייה';
              return (
                <div key={i} style={{ marginBottom: 6 }}>
                  <b>
                    <bdi dir="auto" translate="no">
                      {a.approver}
                    </bdi>
                  </b>{' '}
                  {decisionLabel}
                  {a.note ? (
                    <>
                      {' — '}
                      <bdi dir="auto">{a.note}</bdi>
                    </>
                  ) : null}
                  <span className="sc-muted"> · {formatTs(a.at, locale)}</span>
                </div>
              );
            })}
            {pending &&
              isCleanupRequest &&
              !request.parentCleanupId &&
              !request.cleanupRequestedAt &&
              (!manualTarget || isAdmin) &&
              mayAccessCleanup(request, myGroups, me, isAdmin) && (
                <div style={{ marginTop: 'var(--sc-space-4)' }}>
                  <p>
                    {t(
                      'Use Request DELETE above to send this cleanup to platform admins for approval.',
                    )}
                  </p>
                </div>
              )}
            {pending && canApprove && !request.cleanupKey && (
              <div style={{ marginTop: 14 }}>
                <Field label={t('Note (optional)')}>
                  {({ id: fieldId }) => (
                    <Textarea
                      id={fieldId}
                      rows={2}
                      placeholder={t('Note (optional)')}
                      value={note}
                      onChange={e => setNote(e.target.value)}
                    />
                  )}
                </Field>
                <div className="sc-row" style={{ marginTop: 10 }}>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => decide('approve')}
                  >
                    {t('Approve')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => decide('reject')}
                  >
                    {t('Reject')}
                  </Button>
                </div>
              </div>
            )}
            {pending && canApproveCleanup && (
              <div style={{ marginTop: 14 }}>
                <Field label={t('Note (optional)')}>
                  {({ id: fieldId }) => (
                    <Textarea
                      id={fieldId}
                      rows={2}
                      placeholder={t('Note (optional)')}
                      value={note}
                      onChange={e => setNote(e.target.value)}
                    />
                  )}
                </Field>
                <p className="sc-muted">
                  {t(
                    'Review the DELETE roots and captured payloads above before approving.',
                  )}
                </p>
                {/* Approve and reject sit together, as on any request; the
                    approval still opens its confirmation dialog. */}
                <div className="sc-row sc-row-wrap">
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() => {
                      setCleanupReviewConfirmed(false);
                      setConfirmCleanupApproval(true);
                    }}
                  >
                    {t('Approve DELETE')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => decide('reject')}
                  >
                    {t('Reject cleanup')}
                  </Button>
                </div>
              </div>
            )}
            {pending && !canApprove && (
              <div
                className="sc-muted"
                style={{ marginTop: 'var(--sc-space-2)' }}
              >
                {isCleanupRequest
                  ? t(
                      'Only platform admins can approve cleanup. The owning project can submit a DELETE request.',
                    )
                  : t(
                      'Only the owning service team or an admin can decide this request.',
                    )}
              </div>
            )}
            {!pending && isTerminal(request.state) && (
              <div
                className="sc-muted"
                style={{ marginTop: 'var(--sc-space-2)' }}
              >
                {t('This request is closed.')}
              </div>
            )}
            {error && <InlineError>{error}</InlineError>}
          </CardBody>
        </Card>

        {request.state === 'AWAITING_INPUT' &&
          (request.suspendedNodes?.length ?? 0) > 0 && (
            <div style={{ gridColumn: '1 / -1' }}>
              {/* Not `canApprove`: a suspend step may name its own approving
                  team, so the panel decides node by node. */}
              <SuspendPanel
                requestId={request.id}
                nodes={request.suspendedNodes ?? []}
                isAdmin={isAdmin}
                groups={isCleanupRequest && !isAdmin ? [] : myGroups}
                ownerGroup={
                  isCleanupRequest && !isAdmin ? undefined : request.ownerGroup
                }
                onResumed={load}
              />
            </div>
          )}

        {request.workflowName && (
          <div style={{ gridColumn: '1 / -1' }}>
            <Card>
              <CardHeader
                title={
                  <>
                    {t('Workflow')} ·{' '}
                    {workflowUrl ? (
                      <Link to={workflowUrl} className="sc-link">
                        <bdi dir="ltr" translate="no">
                          {request.workflowName}
                        </bdi>
                      </Link>
                    ) : (
                      <bdi dir="ltr" translate="no">
                        {request.workflowName}
                      </bdi>
                    )}
                  </>
                }
                description={
                  request.workflowPhase
                    ? translateWorkflowPhase(request.workflowPhase, isHebrew)
                    : undefined
                }
                action={
                  // Beside the direction picker, and present for as long as the
                  // run is: stopping used to live in the suspend panel, so it
                  // existed only while something happened to be waiting on a
                  // human. A workflow is worth abandoning whenever it is still
                  // going. Gone once the state is terminal — there is nothing
                  // left to stop, and the backend would record a rejection
                  // against a request that already has an outcome.
                  <div className="sc-row">
                    <GraphDirectionPicker
                      value={workflowDirection}
                      onChange={setWorkflowDirection}
                      id="workflow-dir"
                    />
                    {!isTerminal(request.state) &&
                      (!request.cleanupKey || (cleanupEnabled && isAdmin)) && (
                        <StopWorkflowButton
                          requestId={request.id}
                          isAdmin={isAdmin}
                          groups={isCleanupRequest && !isAdmin ? [] : myGroups}
                          actor={me}
                          requester={request.requester}
                          ownerGroup={
                            isCleanupRequest && !isAdmin
                              ? undefined
                              : request.ownerGroup
                          }
                          onStopped={load}
                        />
                      )}
                  </div>
                }
              />
              <CardBody>
                <WorkflowGraph
                  key={`${request.id}/${request.workflowName}`}
                  direction={workflowDirection}
                  id={request.id}
                  isAdmin={isAdmin}
                  live={!isTerminal(request.state)}
                  onRequestChanged={setRequest}
                />
              </CardBody>
            </Card>
          </div>
        )}

        {/* Bound to this request's own timestamps rather than a bookmarked
            dashboard: the window is exactly what happened while the workflow
            ran. Three independent reasons not to render, all readable here:
            no workflow has shown up yet, the state says there is nothing to
            plot, or platform.grafana.requests is off / absent. */}
        {request.workflowName &&
          ['IN_PROGRESS', 'AWAITING_INPUT', 'SUCCEEDED', 'FAILED'].includes(
            request.state,
          ) &&
          (() => {
            const target = requestDashboardUrl(config, {
              requestId: request.id,
              resourceName: request.resourceName,
              resourceType: request.resourceType,
              requester: request.requester,
              workflowName: request.workflowName,
              workflowNamespace: request.workflowNamespace,
              from: String(new Date(request.createdAt).getTime()),
              to: String(new Date(request.updatedAt).getTime()),
            });
            if (!target) return null;
            return (
              <div style={{ gridColumn: '1 / -1' }}>
                <Card>
                  <CardHeader title={t('Metrics')} />
                  <CardBody>
                    <GrafanaFrame
                      target={target}
                      title={`${t('Metrics for request')} #${request.id}`}
                      height={420}
                    />
                  </CardBody>
                </Card>
              </div>
            );
          })()}

        {/* Last on the page on purpose: you scroll past the whole record —
            params, approvals, workflow — before you reach the thing that
            destroys it. Only shown for states whose workflow cannot still be
            live; the backend refuses the rest regardless. */}
        {canApprove && isDeletable(request.state) && (
          <div style={{ gridColumn: '1 / -1' }}>
            <Card>
              <CardHeader
                title={t('Delete this request')}
                description={t(
                  'Removes the request and its approval history. This cannot be undone.',
                )}
              />
              <CardBody>
                {confirmDelete ? (
                  <div className="sc-row">
                    <Button
                      variant="destructive"
                      disabled={busy}
                      onClick={remove}
                    >
                      {t('Yes, delete request')}{' '}
                      <bdi dir="ltr" translate="no">
                        #{request.id}
                      </bdi>
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setConfirmDelete(false)}
                    >
                      {t('Cancel')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setDeleteError(undefined);
                      setConfirmDelete(true);
                    }}
                  >
                    {t('Delete request')}
                  </Button>
                )}
                {deleteError && <InlineError>{deleteError}</InlineError>}
              </CardBody>
            </Card>
          </div>
        )}
      </div>
      <Dialog
        open={confirmCleanupApproval}
        disableClose={busy}
        onClose={() => {
          if (busy) return;
          setConfirmCleanupApproval(false);
          setCleanupApprovalError(undefined);
        }}
        title={t('Confirm cleanup DELETE')}
        footer={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setConfirmCleanupApproval(false);
                setCleanupApprovalError(undefined);
              }}
            >
              {t('Go back to review')}
            </Button>
            <Button
              variant="destructive"
              disabled={busy || !cleanupReviewConfirmed}
              onClick={() => decide('approve')}
            >
              {busy ? t('Approving…') : cleanupApproveLabel}
            </Button>
          </>
        }
      >
        <p style={{ marginTop: 0 }}>
          {t(
            'By pressing DELETE, you approve deletion of the resources below and start their DELETE workflows. Confirm that you reviewed each resource and its captured payload.',
          )}
        </p>
        {manualTarget?.argoSubmit.workflowTemplate && (
          <p>
            DELETE WorkflowTemplate ·{' '}
            <bdi dir="ltr">{manualTarget.argoSubmit.workflowTemplate}</bdi>
          </p>
        )}
        {request.cleanupTargets?.length ? (
          <ul className="sc-cleanup-confirm-list">
            {request.cleanupTargets.map(target => (
              <li key={target.resourceName}>
                <div>
                  <bdi dir="auto" translate="no">
                    {titleOf(target.resourceName, titles)}
                  </bdi>
                  <span className="sc-muted">
                    <bdi dir="auto" translate="no">
                      {target.resourceType}
                    </bdi>
                  </span>
                </div>
                <Link
                  to={`#cleanup-target-${encodeURIComponent(
                    target.resourceName,
                  )}`}
                  className="sc-link"
                  onClick={() => setConfirmCleanupApproval(false)}
                >
                  {t('Review resource and payload')}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sc-muted">
            {t('Review the cleanup details before deleting.')}
          </p>
        )}
        <Field label={t('Note (optional)')}>
          {({ id: fieldId }) => (
            <Textarea
              id={fieldId}
              rows={2}
              placeholder={t('Note (optional)')}
              value={note}
              disabled={busy}
              onChange={e => setNote(e.target.value)}
            />
          )}
        </Field>
        <label className="sc-cleanup-confirm-check">
          <input
            type="checkbox"
            checked={cleanupReviewConfirmed}
            disabled={busy}
            onChange={event => setCleanupReviewConfirmed(event.target.checked)}
          />
          <span>
            {t('I reviewed the resources and their DELETE payloads.')}
          </span>
        </label>
        {cleanupApprovalError && (
          <InlineError>{cleanupApprovalError}</InlineError>
        )}
      </Dialog>
    </Page>
  );
}
// platform-ai-v291-live-ui-sync
