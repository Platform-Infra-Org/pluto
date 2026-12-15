import { projectLabel } from './projectLabel';

describe('projectLabel', () => {
  it.each([
    ['PLATFORM_platform', 'platform'],
    ['platform_payments', 'payments'],
    ['platform-admins', 'platform-admins'],
    ['checkout', 'checkout'],
    ['PLATFORM_', 'PLATFORM_'],
  ])('%s -> %s', (group, label) => expect(projectLabel(group)).toBe(label));
});
