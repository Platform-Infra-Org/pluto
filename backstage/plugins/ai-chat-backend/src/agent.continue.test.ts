import { continueAfterSubmission, withTurn } from './agent';
import type { ConversationState } from './agent';

const receipt = {
  taskId: 'task-1',
  templateRef: 'template:default/linux-machine',
  submittedAt: '2026-12-24T00:00:00.000Z',
};
const submitted = (): ConversationState => ({
  messages: [{ role: 'user', content: 'a linux vm' }],
  turns: 2,
  transcript: [{ role: 'user', content: 'a linux vm', at: 'x' }],
  draft: { templateRef: receipt.templateRef, title: 'Linux machine' } as any,
  review: {} as any,
  submission: receipt,
  submissionAttempted: true,
});

describe('continueAfterSubmission', () => {
  it('leaves a conversation with nothing submitted alone', () => {
    const state: ConversationState = { messages: [], turns: 0 };
    expect(continueAfterSubmission(state, 'en')).toBe(state);
  });

  it('closes the submitted draft so it can never be edited or sent again', () => {
    const next = continueAfterSubmission(submitted(), 'en');
    expect(next.draft).toBeUndefined();
    expect(next.review).toBeUndefined();
    expect(next.submission).toBeUndefined();
    expect(next.submissionAttempted).toBeUndefined();
    expect(next.submissionChallenge).toBeUndefined();
  });

  it('keeps the conversation and tells the model, without the task id', () => {
    const next = continueAfterSubmission(submitted(), 'en');
    expect(next.messages[0]).toEqual({ role: 'user', content: 'a linux vm' });
    const note = next.messages[1];
    expect(note.role).toBe('assistant');
    expect(note.content).toContain('Linux machine');
    expect(note.content).not.toContain('task-1');
  });

  it('puts the live status card in the transcript, before the next turn', () => {
    const before = continueAfterSubmission(submitted(), 'en');
    const after = withTurn(before, 'what now?', { state: before, reply: 'ok' });
    expect(after.transcript!.map(t => t.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(after.transcript![1].submitted).toEqual(receipt);
  });

  it('closes a draft on request even when the server never recorded the submit', () => {
    const state = {
      ...submitted(),
      submission: undefined,
      submissionAttempted: undefined,
    };
    expect(continueAfterSubmission(state, 'en').draft).toBeDefined();
    const next = continueAfterSubmission(state, 'en', true);
    expect(next.draft).toBeUndefined();
    expect(next.transcript!.at(-1)!.submitted).toBeUndefined();
  });

  it('writes the note in the chat language', () => {
    const next = continueAfterSubmission(submitted(), 'he');
    expect(next.transcript!.at(-1)!.content).toMatch(/[\u0590-\u05FF]/);
  });

  it('remembers what was submitted, and frees its slot of the old copy flag', () => {
    const state = {
      ...submitted(),
      draftSlot: 2,
      platformAgentV2: {
        copies: [1, 2],
        copyFrom: { '1': '40', '2': '44' },
      },
    };
    const next = continueAfterSubmission(state, 'en') as typeof state;
    expect(next.submitted).toEqual([
      { title: 'Linux machine', taskId: 'task-1' },
    ]);
    expect(next.platformAgentV2).toEqual({
      copies: [1],
      copyFrom: { '1': '40' },
    });
    expect(state.platformAgentV2.copies).toEqual([1, 2]);
  });
});
