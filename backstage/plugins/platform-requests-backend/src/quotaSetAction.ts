import { z } from 'zod/v3';
import { InternalActionHandler } from './internalActions';

// Matches the config plugin's int4 cap.
const limit = z.number().int().min(0).max(2147483647);
const paramsSchema = z.object({
  project: z.string().min(1),
  location: z.string().min(1),
  cpuCores: limit,
  memoryGib: limit,
  storageGib: limit,
});

export type QuotaBody = z.infer<typeof paramsSchema> & { updatedBy: string };
export type QuotaLimits = Pick<
  QuotaBody,
  'cpuCores' | 'memoryGib' | 'storageGib'
>;

const RESOURCES = [
  ['cpuCores', 'CPU', 'cores'],
  ['memoryGib', 'Memory', 'GiB'],
  ['storageGib', 'Storage', 'GiB'],
] as const;

/**
 * Applies an approved quota change; params are requester-supplied, so validated
 * here. A request may only raise limits — checked against the quota at approval
 * time, not submit time; admins lower quotas directly, not through requests.
 */
export function createQuotaSetAction(deps: {
  groupsOf: (userRef: string) => Promise<string[]>;
  isAdmin: (userRef: string) => Promise<boolean>;
  /** Current limits; undefined = no row yet (all zero). */
  getQuota: (
    project: string,
    location: string,
  ) => Promise<QuotaLimits | undefined>;
  putQuota: (body: QuotaBody) => Promise<void>;
}): InternalActionHandler {
  return async request => {
    const params = paramsSchema.parse(request.internalAction?.params);
    const member = (await deps.groupsOf(request.requester)).includes(
      `group:default/${params.project}`,
    );
    if (!member && !(await deps.isAdmin(request.requester))) {
      throw new Error(`requester is not a member of ${params.project}`);
    }
    const current = (await deps.getQuota(params.project, params.location)) ?? {
      cpuCores: 0,
      memoryGib: 0,
      storageGib: 0,
    };
    const lowered = RESOURCES.filter(([k]) => params[k] < current[k]).map(
      ([k, label, unit]) =>
        `${label} can't go below the current ${current[k]} ${unit}`,
    );
    if (lowered.length) throw new Error(lowered.join('; '));
    await deps.putQuota({ ...params, updatedBy: `request:${request.id}` });
    const before: QuotaLimits = {
      cpuCores: current.cpuCores,
      memoryGib: current.memoryGib,
      storageGib: current.storageGib,
    };
    return { before };
  };
}
