import { clampDrawerWidth, DRAWER_MIN } from './AiChatShell';

describe('clampDrawerWidth', () => {
  it('keeps the drawer between its minimum and 60% of the viewport', () => {
    expect(clampDrawerWidth(100, 1440)).toBe(DRAWER_MIN);
    expect(clampDrawerWidth(600, 1440)).toBe(600);
    expect(clampDrawerWidth(5000, 1440)).toBe(864);
  });

  it('never caps below the minimum on a small viewport', () => {
    expect(clampDrawerWidth(5000, 500)).toBe(DRAWER_MIN);
  });

  it('stops at 960px on very wide screens', () => {
    expect(clampDrawerWidth(5000, 3000)).toBe(960);
  });
});
