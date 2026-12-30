import { localTimes } from './language';

it('shows a time as the request pages do, in the reader’s own zone', () => {
  const iso = '2026-12-30T22:15:00.000Z';
  const pages = (locale: string) =>
    new Date(iso).toLocaleString(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  expect(localTimes(iso, false)).toBe(pages('en-US'));
  expect(localTimes(`Synced: ${iso}`, true)).toBe(`Synced: ${pages('he-IL')}`);
  expect(localTimes('10.0.0.1, 2026-12-30', false)).toBe(
    '10.0.0.1, 2026-12-30',
  );
});
