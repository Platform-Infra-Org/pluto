import { useState } from 'react';
import { Popover } from '@material-ui/core';
import { Button, usePlutoLanguage } from '@internal/plugin-platform-ui';

export type NodeAction = 'logs' | 'retry-child' | 'retry-main';
export type RetryKind = 'main' | 'child';

const HINT: Record<RetryKind, string> = {
  child:
    "Re-runs its failed steps. The main workflow and the request's status do not change.",
  main: 'Re-runs its failed steps; a failed launch starts a new child. The request goes back to in progress.',
};

/**
 * What a click on a workflow node offers, in one small popover. A retry always
 * names the exact workflow and asks once before anything restarts.
 */
export function WorkflowNodeMenu({
  anchorEl,
  workflow,
  actions,
  onLogs,
  onRetry,
  onClose,
}: {
  anchorEl: HTMLElement | null;
  workflow: string;
  actions: NodeAction[];
  onLogs?: () => void;
  onRetry: (kind: RetryKind) => void;
  onClose: () => void;
}) {
  const { isHebrew, t } = usePlutoLanguage();
  // A node has at most one kind of retry: main or child.
  let kind: RetryKind | undefined;
  if (actions.includes('retry-main')) kind = 'main';
  else if (actions.includes('retry-child')) kind = 'child';
  const [confirming, setConfirming] = useState(
    actions.length === 1 && kind !== undefined,
  );

  return (
    <Popover
      open={Boolean(anchorEl)}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: isHebrew ? 'right' : 'left' }}
    >
      {/* Portalled out of the page, so it carries `.sc` itself for the design
          system's fonts and colours (the variables live on :root). */}
      <div className="sc sc-workflow-menu">
        {confirming && kind ? (
          <div
            role="group"
            aria-label={t(
              kind === 'main' ? 'Retry main workflow' : 'Retry child workflow',
            )}
          >
            <strong>
              {t(
                kind === 'main'
                  ? 'Retry main workflow?'
                  : 'Retry child workflow?',
              )}
            </strong>
            <code dir="ltr">{workflow}</code>
            <span className="sc-workflow-menu-hint">{t(HINT[kind])}</span>
            <div className="sc-row">
              <Button
                variant="outline"
                aria-label={
                  isHebrew ? `ניסיון חוזר ל־${workflow}` : `Retry ${workflow}`
                }
                onClick={() => onRetry(kind!)}
              >
                {t('Retry')}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                {t('Cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <div
            role="group"
            aria-label={
              isHebrew ? `פעולות עבור ${workflow}` : `Actions for ${workflow}`
            }
          >
            {actions.includes('logs') && onLogs && (
              <Button variant="ghost" onClick={onLogs}>
                {t('View pod logs')}
              </Button>
            )}
            {kind && (
              <Button variant="ghost" onClick={() => setConfirming(true)}>
                {t(
                  kind === 'main'
                    ? 'Retry main workflow…'
                    : 'Retry child workflow…',
                )}
              </Button>
            )}
          </div>
        )}
      </div>
    </Popover>
  );
}
