import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { Button, Select } from '@internal/plugin-platform-ui';
import {
  ChildWorkflow,
  isWorkflowFailure,
} from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';

export function WorkflowLogsPanel({
  requestId,
  workflow,
  onRetried,
}: {
  requestId: number;
  workflow: ChildWorkflow;
  onRetried?: (phase?: string) => void;
}) {
  const api = useApi(requestsApiRef);
  const pods = workflow.nodes.filter(
    node =>
      node.type === 'Pod' && isWorkflowFailure(node.phase) && node.podName,
  );
  const [nodeId, setNodeId] = useState(pods[0]?.id);
  const [logs, setLogs] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  const [retryRequested, setRetryRequested] = useState(false);

  const retry = async () => {
    if (!onRetried || retrying) return;
    setRetrying(true);
    setRetryFailed(false);
    setRetryRequested(false);
    try {
      const { phase } = await api.retryResourceWorkflow(
        requestId,
        workflow.name,
      );
      setRetryRequested(true);
      onRetried(phase);
    } catch {
      setRetryFailed(true);
    } finally {
      setRetrying(false);
    }
  };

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
              <span className="sc-pod-log-failure-label">Failed step</span>
              <h3>{selected.name}</h3>
              <div className="sc-pod-log-meta">
                <span>
                  Pod <code>{selected.podName}</code>
                </span>
                {lineCount > 0 && (
                  <span>
                    {lineCount} {lineCount === 1 ? 'line' : 'lines'}
                  </span>
                )}
              </div>
            </>
          ) : (
            <h3>Pod logs</h3>
          )}
        </div>
        {onRetried && (
          <Button
            className="sc-pod-log-retry"
            variant="outline"
            onClick={retry}
            disabled={retrying}
          >
            {retrying ? 'Retrying…' : 'Retry workflow'}
          </Button>
        )}
      </div>
      <div className="sc-pod-log-body">
        {pods.length > 1 && (
          <Select
            aria-label="Failed pod"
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
          <p>Argo did not report a failed pod for this workflow.</p>
        )}
        {selected && failed && <p role="alert">Pod logs are unavailable.</p>}
        {retryFailed && (
          <p role="alert">
            Could not retry the workflow. Check its current status and try
            again.
          </p>
        )}
        {retryRequested && <p role="status">Retry requested in Argo.</p>}
        {selected && !failed && logs === undefined && (
          <p role="status">Loading pod logs…</p>
        )}
        {logs === '' && <p>Argo returned no log lines for this pod.</p>}
        {logs && (
          <div
            role="region"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The log viewport must accept keyboard scrolling.
            tabIndex={0}
            aria-label="Pod log output"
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
