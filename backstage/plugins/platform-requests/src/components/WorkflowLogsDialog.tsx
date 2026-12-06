import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from '@material-ui/core';
import { Button, Select } from '@internal/plugin-platform-ui';
import {
  ChildWorkflow,
  isWorkflowFailure,
} from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';

export function WorkflowLogsDialog({
  requestId,
  workflow,
  onClose,
}: {
  requestId: number;
  workflow: ChildWorkflow;
  onClose: () => void;
}) {
  const api = useApi(requestsApiRef);
  const pods = workflow.nodes.filter(
    node =>
      node.type === 'Pod' && isWorkflowFailure(node.phase) && node.podName,
  );
  const [nodeId, setNodeId] = useState(pods[0]?.id);
  const [logs, setLogs] = useState<string>();
  const [failed, setFailed] = useState(false);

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
  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="md"
      aria-labelledby="workflow-logs-title"
    >
      <DialogTitle id="workflow-logs-title">Pod logs</DialogTitle>
      <DialogContent dividers>
        <p>{workflow.name}</p>
        {pods.length > 1 && (
          <Select
            aria-label="Failed pod"
            value={nodeId}
            onChange={event => setNodeId(event.target.value)}
          >
            {pods.map(pod => (
              <option key={pod.id} value={pod.id}>
                {pod.name}
              </option>
            ))}
          </Select>
        )}
        {selected && <p className="sc-muted">{selected.podName}</p>}
        {!selected && (
          <p>Argo did not report a failed pod for this workflow.</p>
        )}
        {selected && failed && <p role="alert">Pod logs are unavailable.</p>}
        {selected && !failed && logs === undefined && (
          <p role="status">Loading pod logs…</p>
        )}
        {logs !== undefined && (
          <Box
            component="pre"
            tabIndex={0}
            aria-label="Pod log output"
            style={{
              maxHeight: '55vh',
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
            }}
          >
            {logs || 'Argo returned no log lines for this pod.'}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
