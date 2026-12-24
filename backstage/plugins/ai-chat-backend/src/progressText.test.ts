import { progressText, PROGRESS } from './progressText';

test('every key has both languages', () => {
  for (const key of Object.keys(PROGRESS) as (keyof typeof PROGRESS)[]) {
    expect(progressText(key, 'en')).toMatch(/[a-z]/i);
    expect(progressText(key, 'en')).not.toMatch(/[\u0590-\u05FF]/);
    expect(progressText(key, 'he')).toMatch(/[\u0590-\u05FF]/);
  }
});
