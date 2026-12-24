/** Explicit human review marker; never creates a Scaffolder task or platform request. */
import { createHash } from 'node:crypto';
import { type DraftAccess, type RequestDraft, updateDraft } from './draft';

export type DraftReview = { fingerprint: string; confirmedAt: string };

export function fingerprint(draft: RequestDraft): string {
  const pairs = Object.entries(draft.values).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return createHash('sha256')
    .update(JSON.stringify([draft.templateRef, pairs]))
    .digest('hex');
}
export async function confirmDraftReview(
  access: DraftAccess,
  current: RequestDraft | undefined,
): Promise<{
  draft: RequestDraft;
  review: DraftReview;
}> {
  if (!current) throw new Error('No request draft to review');
  // Re-fetch current schema AND live dynamic option lists at the moment of confirmation.
  const draft = await updateDraft({
    ...access,
    current,
    templateRef: current.templateRef,
  });
  if (!draft.readyForReview)
    throw new Error('Request draft is incomplete or requires a dedicated form');
  return {
    draft,
    review: {
      fingerprint: fingerprint(draft),
      confirmedAt: new Date().toISOString(),
    },
  };
}
