/**
 * Up to five drafts in one chat. `state.draft` stays the active one, so every
 * draft route (edit, sync, review, submit) keeps working on it unchanged; the
 * others wait in `state.drafts`. Each keeps its slot number (Draft 1–5), so the
 * tabs do not move when the active one changes.
 */
import type { ConversationState } from './agent';
import type { RequestDraft } from './draft';

export const MAX_DRAFTS = 5;
export type ParkedDraft = { slot: number; draft: RequestDraft };
export type DraftTab = {
  slot: number;
  title: string;
  ready: boolean;
  active: boolean;
};

type DraftSet = Pick<ConversationState, 'draft' | 'drafts' | 'draftSlot'>;

const slotOf = (s: DraftSet) => s.draftSlot ?? 1;
const used = (s: DraftSet) => [
  ...(s.draft ? [slotOf(s)] : []),
  ...(s.drafts ?? []).map(p => p.slot),
];
export const draftCount = (s: DraftSet) => used(s).length;
const freeSlot = (s: DraftSet) => {
  const taken = new Set(used(s));
  for (let i = 1; i <= MAX_DRAFTS; i++) if (!taken.has(i)) return i;
  return undefined;
};

/** The tabs, in slot order. */
export function draftTabs(s: DraftSet): DraftTab[] {
  return [
    ...(s.draft ? [{ slot: slotOf(s), draft: s.draft, active: true }] : []),
    ...(s.drafts ?? []).map(p => ({ ...p, active: false })),
  ]
    .sort((a, b) => a.slot - b.slot)
    .map(({ slot, draft, active }) => ({
      slot,
      title: draft.title,
      ready: draft.readyForReview,
      active,
    }));
}

/**
 * Makes another draft active; the current one waits with its values. Its
 * review and submit challenge belonged to the draft that was active.
 */
export function switchDraft<S extends ConversationState>(
  s: S,
  slot: number,
): S {
  if (s.draft && slotOf(s) === slot) return s;
  const target = (s.drafts ?? []).find(p => p.slot === slot);
  if (!target) throw new Error('draft_not_found');
  return {
    ...s,
    draft: target.draft,
    draftSlot: slot,
    drafts: [
      ...(s.drafts ?? []).filter(p => p.slot !== slot),
      ...(s.draft ? [{ slot: slotOf(s), draft: s.draft }] : []),
    ],
    review: undefined,
    submissionChallenge: undefined,
  };
}

/** After the active draft is closed: the lowest waiting slot opens. */
export function promoteNext<S extends ConversationState>(s: S): S {
  if (s.draft || !s.drafts?.length) return s;
  const next = [...s.drafts].sort((a, b) => a.slot - b.slot)[0];
  return switchDraft({ ...s, draft: undefined }, next.slot);
}

/**
 * Throws one draft away. A waiting one goes and the open one stays open; the
 * open one goes with its review and submit challenge, and the next waiting
 * draft opens.
 */
export function discardDraft<S extends ConversationState>(
  s: S,
  slot?: number,
): S {
  if (slot !== undefined && !(s.draft && slotOf(s) === slot)) {
    if (!(s.drafts ?? []).some(p => p.slot === slot))
      throw new Error('draft_not_found');
    return { ...s, drafts: (s.drafts ?? []).filter(p => p.slot !== slot) };
  }
  if (!s.draft) throw new Error('no_draft');
  return promoteNext({
    ...s,
    draft: undefined,
    review: undefined,
    submissionChallenge: undefined,
  });
}

/** Parks the active draft and frees a slot for a new one; undefined when full. */
export function startNewDraft<S extends ConversationState>(
  s: S,
): S | undefined {
  if (!s.draft) return s;
  const slot = freeSlot(s);
  if (slot === undefined) return undefined;
  return {
    ...s,
    drafts: [...(s.drafts ?? []), { slot: slotOf(s), draft: s.draft }],
    draft: undefined,
    draftSlot: slot,
    review: undefined,
    submissionChallenge: undefined,
  };
}

/** Adds waiting copies of `draft` until there are `count` like it, within the limit. */
export function addCopies<S extends ConversationState>(
  s: S,
  draft: RequestDraft,
  copies: number,
): S {
  let next = s;
  for (let i = 0; i < copies; i++) {
    const slot = freeSlot(next);
    if (slot === undefined) break;
    next = { ...next, drafts: [...(next.drafts ?? []), { slot, draft }] };
  }
  return next;
}
