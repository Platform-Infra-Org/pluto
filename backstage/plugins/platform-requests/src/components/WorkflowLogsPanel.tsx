import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  Button,
  Select,
  formatCount,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import {
  ChildWorkflow,
  isWorkflowFailure,
} from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';
import { WorkflowNodeMenu } from './WorkflowNodeMenu';

export function WorkflowLogsPanel({
  requestId,
  workflow,
  onRetry,
}: {
  requestId: number;
  workflow: ChildWorkflow;
  /** Retry this child workflow; present only for an admin on a failed run. */
  onRetry?: () => void;
}) {
  const { isHebrew, locale, t } = usePlutoLanguage();
  const api = useApi(requestsApiRef);
  const pods = workflow.nodes.filter(
    node =>
      node.type === 'Pod' && isWorkflowFailure(node.phase) && node.podName,
  );
  const [nodeId, setNodeId] = useState(pods[0]?.id);
  const [logs, setLogs] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retryAnchor, setRetryAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!nodeId) return undefined;
    const controller = new AbortController();
    setLogs(undefined);
    setFailed(false);
    api
      .getWorkflowPodLogs(requestId, workflow.name, nodeId, controller.signal)
      .then(response => {
        if (!controller.signal.aborted) setLogs(response.logs);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [api, requestId, workflow.name, nodeId]);

  const selected = pods.find(pod => pod.id === nodeId);
  const lineCount = logs ? logs.split('\n').length : 0;
  return (
    <div className="sc-pod-log-panel">
      <div className="sc-pod-log-heading">
        <div className="sc-pod-log-title">
          {selected ? (
            <>
              <span className="sc-pod-log-failure-label">{t('Failed step')}</span>
              <h3>
                <bdi dir="ltr" translate="no">
                  {selected.name}
                </bdi>
              </h3>
              <div className="sc-pod-log-meta">
                <span>
                  Pod <code dir="ltr">{selected.podName}</code>
                </span>
                {lineCount > 0 && (
                  <span>
                    {formatCount(
                      lineCount,
                      isHebrew,
                      {
                        enOne: 'line',
                        enMany: 'lines',
                        heOne: 'שורה אחת',
                        heMany: 'שורות',
                      },
                      locale,
                    )}
                  </span>
                )}
              </div>
            </>
          ) : (
            <h3>{t('Pod Logs')}</h3>
          )}
        </div>
        {onRetry && (
          <Button
            className="sc-pod-log-retry"
            variant="outline"
            onClick={event => setRetryAnchor(event.currentTarget)}
            aria-label={
              isHebrew
                ? `ניסיון חוזר לתהליך המשנה ${workflow.name}`
                : `Retry child workflow ${workflow.name}`
            }
          >
            {t('Retry child workflow')}
          </Button>
        )}
      </div>
      {onRetry && retryAnchor && (
        <WorkflowNodeMenu
          anchorEl={retryAnchor}
          workflow={workflow.name}
          actions={['retry-child']}
          onRetry={() => {
            setRetryAnchor(null);
            onRetry();
          }}
          onClose={() => setRetryAnchor(null)}
        />
      )}
      <div className="sc-pod-log-body">
        {pods.length > 1 && (
          <Select
            aria-label={t('Failed pod')}
            value={nodeId}
            onChange={event => setNodeId(event.target.value)}
          >
            {pods.map(pod => (
              <option key={pod.id} value={pod.id}>
                {pod.name} · {pod.podName}
              </option>
            ))}
          </Select>
        )}
        {!selected && (
          <p>{t('Argo did not report a failed pod for this workflow.')}</p>
        )}
        {selected && failed && (
          <p role="alert">{t('Pod logs are unavailable.')}</p>
        )}
        {selected && !failed && logs === undefined && (
          <p role="status">{t('Loading pod logs…')}</p>
        )}
        {logs === '' && <p>{t('Argo returned no log lines for this pod.')}</p>}
        {logs && (
          <div
            role="region"
            dir="ltr"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The log viewport must accept keyboard scrolling.
            tabIndex={0}
            aria-label={t('Pod log output')}
            className="sc-pod-log-viewport"
          >
            <div className="sc-pod-log-lines">
              <pre aria-hidden="true" className="sc-pod-log-gutter">
                {Array.from(
                  { length: lineCount },
                  (_, index) => index + 1,
                ).join('\n')}
              </pre>
              <pre>{logs}</pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
