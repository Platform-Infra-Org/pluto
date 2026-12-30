import { continueToReview, createFormPath } from './createForm';

const formData = (path: string) =>
  JSON.parse(new URL(path, 'http://x').searchParams.get('formData')!);

it('opens the template’s own page with the values nested, without secrets', () => {
  const path = createFormPath({
    templateRef: 'template:default/linux-array',
    values: {
      'metadata.space': 'a&b',
      'metadata.region': 'us',
      machines: [{ cpu: 2 }],
      password: '__secret_entered__',
    },
  });
  expect(path).toMatch(/^\/create\/templates\/default\/linux-array\?/);
  expect(formData(path)).toEqual({
    metadata: { space: 'a&b', region: 'us' },
    machines: [{ cpu: 2 }],
  });
});

it('never leaves the creation pages for a malformed ref', () => {
  for (const templateRef of ['template:../admin', 'https://evil.test/x'])
    expect(createFormPath({ templateRef, values: {} })).toBe('/create');
});

describe('continueToReview', () => {
  /** A wizard of these pages; its Next opens the following one. */
  function wizard(pages: { valid: boolean }[]) {
    const seen: number[] = [];
    const open = (i: number) => {
      document.body.innerHTML = `<div class="platform-ai-widget"><div class="MuiStepper-root"></div><div><form id="chat"></form></div></div>
        <div class="MuiStepper-root"></div><div>${
          pages[i] ? '<form id="page"></form>' : 'summary'
        }</div>`;
      const form = document.querySelector<HTMLFormElement>('#page');
      if (!form) return;
      form.checkValidity = () => pages[i].valid;
      form.requestSubmit = () => {
        seen.push(i);
        if (pages[i].valid) open(i + 1);
      };
    };
    open(0);
    return seen;
  }
  beforeEach(() => {
    jest.useFakeTimers();
    sessionStorage.setItem('platform-ai-review', '1');
  });
  afterEach(() => {
    jest.useRealTimers();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  it('goes through every page to the summary, once', () => {
    const seen = wizard([{ valid: true }, { valid: true }]);
    continueToReview();
    jest.advanceTimersByTime(30_000);
    expect(seen).toEqual([0, 1]);
    expect(document.body.textContent).toContain('summary');
    expect(sessionStorage.getItem('platform-ai-review')).toBeNull();
  });

  it('stays on a page that is not valid', () => {
    const seen = wizard([{ valid: true }, { valid: false }, { valid: true }]);
    continueToReview();
    jest.advanceTimersByTime(60_000);
    expect(seen).toEqual([0, 1]);
  });

  it('leaves the page to a user who touches it', () => {
    const seen = wizard([{ valid: true }]);
    continueToReview();
    window.dispatchEvent(new Event('pointerdown'));
    jest.advanceTimersByTime(30_000);
    expect(seen).toEqual([]);
  });

  it('does nothing for a form opened to be filled in', () => {
    sessionStorage.clear();
    const seen = wizard([{ valid: true }]);
    continueToReview();
    jest.advanceTimersByTime(30_000);
    expect(seen).toEqual([]);
  });
});
