import { Badge } from '@internal/plugin-platform-ui';

/**
 * Request states use the same badge as the rest of Pluto: the tones match
 * stateBadge in plugin-platform-requests (RequestsPage.tsx), and the label is
 * always the exact state name.
 */
const STATE_TONE: Record<
  string,
  'warning' | 'primary' | 'success' | 'destructive' | 'muted'
> = {
  PENDING_APPROVAL: 'warning',
  APPROVED: 'primary',
  IN_PROGRESS: 'primary',
  AWAITING_INPUT: 'warning',
  SUCCEEDED: 'success',
  FAILED: 'destructive',
  REJECTED: 'muted',
  EXPIRED: 'muted',
};

export const isRequestState = (value: string) => value in STATE_TONE;

export function StateBadge({ state }: { state: string }) {
  return (
    <Badge tone={STATE_TONE[state] ?? 'muted'} dot>
      <bdi dir="ltr">{state}</bdi>
    </Badge>
  );
}
