import { fitResult } from './smart-agent';

const item = (i: number) => ({ ref: `T${i}`, description: 'x'.repeat(450) });

it('passes a result that fits through unchanged', () => {
  const out = { templates: [item(1)], offset: 0 };
  expect(fitResult(out, 22000)).toBe(JSON.stringify(out));
});

it('trims the longest list to fit and says where the rest starts', () => {
  const out = {
    templates: Array.from({ length: 100 }, (_, i) => item(i)),
    offset: 50,
    matched: 300,
  };
  const text = fitResult(out, 22000);
  const fitted = JSON.parse(text);
  expect(text.length).toBeLessThanOrEqual(22000);
  expect(fitted.templates.length).toBeGreaterThan(30);
  expect(fitted.templates[0]).toEqual(item(0));
  expect(fitted).toMatchObject({
    matched: 300,
    shownForSize: fitted.templates.length,
    nextOffset: 50 + fitted.templates.length,
  });
});

it('still refuses a result with no list to trim', () => {
  const text = fitResult({ schema: 'x'.repeat(30000) }, 22000);
  expect(JSON.parse(text)).toMatchObject({ error: 'tool_result_too_large' });
});
