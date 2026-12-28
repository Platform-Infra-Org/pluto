import { act, render, screen } from '@testing-library/react';
import { RequestTracker } from './OperationsV300';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));

afterEach(() => jest.useRealTimers());

it('keeps following a request that waits for approval past five minutes', async () => {
  jest.useFakeTimers();
  const request = jest.fn(async () => ({
    items: [{ id: 7, state: 'PENDING_APPROVAL' }],
    taskMatched: true,
    truncated: false,
  }));
  render(<RequestTracker request={request as any} taskId="task-1" />);
  await act(async () => {});
  // Six minutes of five-second ticks.
  for (let i = 0; i < 72; i++)
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
  expect(screen.queryByText('Tracking complete')).toBeNull();
  expect(screen.getByText('Updating automatically')).toBeTruthy();
  const calls = request.mock.calls.length;
  // After five minutes it checks about once a minute, not every five seconds.
  for (let i = 0; i < 24; i++)
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
  expect(request.mock.calls.length - calls).toBeGreaterThanOrEqual(1);
  expect(request.mock.calls.length - calls).toBeLessThanOrEqual(3);
});

it('says complete only once every request is finished', async () => {
  const request = jest.fn(async () => ({
    items: [{ id: 7, state: 'SUCCEEDED' }],
    taskMatched: true,
    truncated: false,
  }));
  render(<RequestTracker request={request as any} taskId="task-1" />);
  expect(await screen.findByText('Tracking complete')).toBeTruthy();
});

it('shows the request page steps for one tracked request', async () => {
  const request = jest.fn(async () => ({
    items: [{ id: 7, state: 'IN_PROGRESS' }],
    taskMatched: true,
    truncated: false,
  }));
  render(<RequestTracker request={request as any} ids={[7]} />);
  const steps = await screen.findByRole('list', {
    name: 'Request checkpoints',
  });
  expect(steps.textContent).toContain('Execution');
  expect(steps.querySelector('[aria-current="step"]')?.textContent).toContain(
    'In progress',
  );
});
