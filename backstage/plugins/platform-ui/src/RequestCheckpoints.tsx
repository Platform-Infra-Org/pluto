import { type RequestState } from '@internal/plugin-platform-common';
import { usePlutoLanguage } from './language';

const stages = ['Submitted', 'Approval', 'Execution', 'Outcome'] as const;
const stateCheckpoint = {
  PENDING_APPROVAL: { index: 1, label: 'Awaiting approval', tone: 'waiting' },
  APPROVED: { index: 2, label: 'Ready to run', tone: 'active' },
  IN_PROGRESS: { index: 2, label: 'In progress', tone: 'active' },
  AWAITING_INPUT: { index: 2, label: 'Awaiting input', tone: 'waiting' },
  SUCCEEDED: { index: 3, label: 'Completed', tone: 'success' },
  FAILED: { index: 3, label: 'Failed', tone: 'stopped' },
  REJECTED: { index: 1, label: 'Rejected', tone: 'stopped' },
  EXPIRED: { index: 1, label: 'Expired', tone: 'stopped' },
} satisfies Record<
  RequestState,
  { index: number; label: string; tone: string }
>;

export function RequestCheckpoints({ state }: { state: RequestState }) {
  const { t } = usePlutoLanguage();
  const checkpoint = stateCheckpoint[state];

  return (
    // .sc parent: its styles are scoped under the app root, and the chat drawer sits outside it.
    <div className="sc">
      <ol
        className="sc-request-checkpoints"
        aria-label={t('Request checkpoints')}
      >
        {stages.map((stage, index) => {
          const current = index === checkpoint.index;
          // A failed request may have failed before Argo accepted it. The
          // execution checkpoint only counts as complete after a successful run.
          const reached =
            index < checkpoint.index && !(index === 2 && state === 'FAILED');
          let tone: string | undefined;
          if (reached) tone = 'reached';
          if (current) tone = checkpoint.tone;
          const showCheck = reached || (current && tone === 'success');
          return (
            <li
              key={stage}
              aria-current={current ? 'step' : undefined}
              data-checkpoint={tone}
            >
              <span className="sc-request-checkpoint-node" aria-hidden="true">
                {showCheck ? (
                  '✓'
                ) : (
                  <span className="sc-request-checkpoint-number">
                    {index + 1}
                  </span>
                )}
                {current && tone === 'active' && (
                  <span className="sc-request-checkpoint-spinner" />
                )}
              </span>
              <span className="sc-request-checkpoint-label">{t(stage)}</span>
              {current && (
                <span className="sc-request-checkpoint-state">
                  {t(checkpoint.label)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
