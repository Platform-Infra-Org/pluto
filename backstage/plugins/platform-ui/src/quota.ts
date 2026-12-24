import { ConfigApi } from '@backstage/core-plugin-api';

/** `platform.quota.enabled`: the one switch for the whole quota capability. */
export function isQuotaEnabled(config: ConfigApi): boolean {
  return config.getOptionalBoolean('platform.quota.enabled') ?? false;
}
