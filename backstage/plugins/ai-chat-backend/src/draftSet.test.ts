import { continueAfterSubmission } from './agent';
import {
  addCopies,
  discardDraft,
  draftTabs,
  promoteNext,
  startNewDraft,
  switchDraft,
} from './draftSet';

const d = (title: string, ready = false) =>
  ({ title, readyForReview: ready, templateRef: 'template:default/t' } as any);
const base = { messages: [], turns: 0 } as any;

it('makes copies up to five drafts, numbered 1 to 5', () => {
  const s = addCopies({ ...base, draft: d('A') }, d('A'), 9);
  expect(draftTabs(s).map(t => t.slot)).toEqual([1, 2, 3, 4, 5]);
  expect(
    draftTabs(s)
      .filter(t => t.active)
      .map(t => t.slot),
  ).toEqual([1]);
});

it('switching keeps every draft and its number', () => {
  const s = switchDraft(
    {
      ...base,
      draft: d('A'),
      drafts: [{ slot: 2, draft: d('B') }],
      review: {},
    },
    2,
  );
  expect(s.draft.title).toBe('B');
  expect(s.review).toBeUndefined();
  expect(draftTabs(s)).toEqual([
    { slot: 1, title: 'A', ready: false, active: false },
    { slot: 2, title: 'B', ready: false, active: true },
  ]);
  expect(() => switchDraft(s, 4)).toThrow('draft_not_found');
});

it('a new draft keeps the current one waiting, and stops at five', () => {
  const s = startNewDraft({ ...base, draft: d('A') })!;
  expect(s.draft).toBeUndefined();
  expect(s.draftSlot).toBe(2);
  expect(s.drafts).toEqual([{ slot: 1, draft: d('A') }]);
  const full = addCopies({ ...base, draft: d('A') }, d('A'), 4);
  expect(startNewDraft(full)).toBeUndefined();
});

it('after a submit the next waiting draft opens', () => {
  const s = continueAfterSubmission(
    {
      ...base,
      draft: d('A'),
      draftSlot: 1,
      drafts: [
        { slot: 3, draft: d('C') },
        { slot: 2, draft: d('B') },
      ],
      submission: { taskId: 't', templateRef: 'template:default/t' },
    },
    'en',
  );
  expect(s.draft?.title).toBe('B');
  expect(s.draftSlot).toBe(2);
  expect(s.submission).toBeUndefined();
  expect(s.messages.at(-1)?.content).toContain('(Draft 2), is now open');
  expect(promoteNext({ ...base, drafts: [] })).toEqual({ ...base, drafts: [] });
});

describe('throwing a draft away', () => {
  const three = {
    ...base,
    draft: d('C'),
    draftSlot: 3,
    drafts: [
      { slot: 1, draft: d('A') },
      { slot: 2, draft: d('B') },
    ],
    review: { r: 1 },
    submissionChallenge: { c: 1 },
  };
  it('a waiting one goes and the open one stays open, review and all', () => {
    const s = discardDraft(three, 1);
    expect(s.draft?.title).toBe('C');
    expect(s.draftSlot).toBe(3);
    expect(s.drafts?.map((p: any) => p.slot)).toEqual([2]);
    expect(s.review).toEqual({ r: 1 });
  });
  it('the open one goes with its review, and the next waiting one opens', () => {
    const s = discardDraft(three, 3);
    expect(s.draft?.title).toBe('A');
    expect(s.review).toBeUndefined();
    expect(s.submissionChallenge).toBeUndefined();
  });
  it('the last one goes with its review and submit challenge', () => {
    const s = discardDraft({
      ...base,
      draft: d('A'),
      review: {},
      submissionChallenge: {},
    });
    expect(s.draft).toBeUndefined();
    expect(s.review).toBeUndefined();
    expect(s.submissionChallenge).toBeUndefined();
  });
  it('refuses a draft that does not exist', () => {
    expect(() => discardDraft(three, 5)).toThrow('draft_not_found');
    expect(() => discardDraft(base)).toThrow('no_draft');
  });
});

it('a draft submitted in the browser is not kept when the user switches tabs', () => {
  // The browser submitted Draft 1 but its receipt was never recorded here.
  const state = {
    ...base,
    draft: d('A'),
    drafts: [{ slot: 2, draft: d('B') }],
  };
  const after = continueAfterSubmission(state, 'en', true);
  const s = switchDraft(after, 2);
  expect(s.draft?.title).toBe('B');
  expect(draftTabs(s).map(t => t.title)).toEqual(['B']);
});
