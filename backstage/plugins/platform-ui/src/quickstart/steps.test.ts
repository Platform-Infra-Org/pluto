import { navItemVisible } from '../navVisibility';
import { enabledSteps, QUICKSTART_STEPS, QUICKSTART_VERSION } from './steps';

describe('the quickstart steps', () => {
  it('has steps at all', () => {
    expect(QUICKSTART_STEPS.length).toBeGreaterThan(0);
  });

  it('gives every step an id, a selector, a title and a body', () => {
    for (const s of QUICKSTART_STEPS) {
      expect(`${s.id}:id`).not.toBe(':id');
      expect(`${s.id}:selector`).toBe(`${s.id}:selector`);
      expect(s.selector.trim().length).toBeGreaterThan(0);
      expect(s.title.trim().length).toBeGreaterThan(0);
      expect(s.body.trim().length).toBeGreaterThan(0);
    }
  });

  it('never reuses an id', () => {
    const ids = QUICKSTART_STEPS.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('never highlights the same element twice', () => {
    // The copy-paste this catches: two steps pointing at one element, which
    // reads as the tour getting stuck.
    const selectors = QUICKSTART_STEPS.map(s => s.selector);
    expect(new Set(selectors).size).toBe(selectors.length);
  });

  it('has a version to compare stored progress against', () => {
    expect(Number.isInteger(QUICKSTART_VERSION)).toBe(true);
    expect(QUICKSTART_VERSION).toBeGreaterThan(0);
  });
});

describe('enabledSteps', () => {
  const ids = (has: Parameters<typeof enabledSteps>[1]) =>
    enabledSteps(QUICKSTART_STEPS, has).map(s => s.id);
  const everything = { route: () => true, assistant: true };

  it('keeps every step when everything is on', () => {
    expect(ids(everything)).toEqual(QUICKSTART_STEPS.map(s => s.id));
  });

  it('drops the quota step when the quota page is disabled', () => {
    const got = ids({ ...everything, route: p => p !== '/quota' });
    expect(got).not.toContain('quota');
    expect(got).toContain('resources');
  });

  it('drops the quota step with quotas off', () => {
    const route = (p: string) => navItemVisible(p, true, { quota: false });
    expect(ids({ ...everything, route })).not.toContain('quota');
  });

  it('drops the assistant step when the chat is off', () => {
    expect(ids({ ...everything, assistant: false })).not.toContain('assistant');
  });
});
