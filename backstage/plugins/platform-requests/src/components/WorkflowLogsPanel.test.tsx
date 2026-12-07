import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { ChildWorkflow } from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';
import { WorkflowLogsPanel } from './WorkflowLogsPanel';

const workflow: ChildWorkflow = {
  name: 'delete-db-a',
  parentName: 'batch',
  phase: 'Failed',
  nodes: [
    {
      id: 'failed-node',
      name: 'Delete database',
      phase: 'Failed',
      type: 'Pod',
      podName: 'failed-pod',
      children: [],
    },
  ],
};

it('shows the selected pod logs inline and offers retry only when enabled', async () => {
  const retryResourceWorkflow = jest
    .fn()
    .mockResolvedValue({ phase: 'Running' });
  const afterRetry = jest.fn();
  const getWorkflowPodLogs = jest
    .fn()
    .mockResolvedValue({ logs: 'Failed to delete the database' });
  const panel = (onRetried?: (phase?: string) => void) => (
    <TestApiProvider
      apis={[[requestsApiRef, { retryResourceWorkflow, getWorkflowPodLogs }]]}
    >
      <WorkflowLogsPanel
        requestId={42}
        workflow={workflow}
        onRetried={onRetried}
      />
    </TestApiProvider>
  );
  const { rerender } = render(panel());
  expect(screen.getByRole('heading', { name: 'Delete database' })).toBeVisible();
  expect(screen.getByText('failed-pod')).toBeVisible();
  expect(
    await screen.findByText('Failed to delete the database'),
  ).toBeInTheDocument();
  expect(getWorkflowPodLogs).toHaveBeenCalledWith(
    42,
    'delete-db-a',
    'failed-node',
    expect.anything(),
  );
  expect(
    screen.queryByRole('button', { name: 'Retry workflow' }),
  ).not.toBeInTheDocument();
  rerender(panel(afterRetry));
  fireEvent.click(screen.getByRole('button', { name: 'Retry workflow' }));
  expect(retryResourceWorkflow).toHaveBeenCalledWith(42, 'delete-db-a');
  await waitFor(() => expect(afterRetry).toHaveBeenCalledWith('Running'));
});
