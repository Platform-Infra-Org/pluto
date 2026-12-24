import { MockConfigApi } from '@backstage/test-utils';
import { isQuotaEnabled } from './quota';

describe('isQuotaEnabled', () => {
  it('defaults to off', () => {
    expect(isQuotaEnabled(new MockConfigApi({}))).toBe(false);
    expect(
      isQuotaEnabled(
        new MockConfigApi({ platform: { quota: { enabled: true } } }),
      ),
    ).toBe(true);
  });
});
