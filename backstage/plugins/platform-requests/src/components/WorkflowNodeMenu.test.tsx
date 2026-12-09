import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { WorkflowNodeMenu } from './WorkflowNodeMenu';

const anchor = () => document.body.appendChild(document.createElement('button'));

it('lists the node actions, then asks before retrying the named workflow', () => {
  const onLogs = jest.fn();
  const onRetry = jest.fn();
  const onClose = jest.fn();
  render(
    <WorkflowNodeMenu
      anchorEl={anchor()}
      workflow="create-vm-x1"
      actions={['logs', 'retry-child']}
      onLogs={onLogs}
      onRetry={onRetry}
      onClose={onClose}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'View pod logs' }));
  expect(onLogs).toHaveBeenCalled();

  fireEvent.click(
    screen.getByRole('button', { name: 'Retry child workflow…' }),
  );
  expect(onRetry).not.toHaveBeenCalled();
  expect(screen.getByText('Retry child workflow?')).toBeVisible();
  expect(screen.getByText('create-vm-x1')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry create-vm-x1' }));
  expect(onRetry).toHaveBeenCalledWith('child');
});

it('goes straight to the confirmation when retry is the only action', () => {
  const onRetry = jest.fn();
  const onClose = jest.fn();
  render(
    <WorkflowNodeMenu
      anchorEl={anchor()}
      workflow="main-wf"
      actions={['retry-main']}
      onRetry={onRetry}
      onClose={onClose}
    />,
  );
  expect(screen.getByText('Retry main workflow?')).toBeVisible();
  expect(screen.getByText('main-wf')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalled();
  expect(onRetry).not.toHaveBeenCalled();
});
