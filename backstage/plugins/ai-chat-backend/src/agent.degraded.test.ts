import { withTurn } from './agent';

it('saves that a reply was not finished, so a reopened chat still says so', () => {
  const state = { messages: [], turns: 1 };
  const saved = (degraded?: boolean) =>
    withTurn(state, 'q', { state, reply: 'r', degraded }).transcript?.[1];
  expect(saved(true)).toMatchObject({ degraded: true });
  expect(saved(false)).not.toHaveProperty('degraded');
});
