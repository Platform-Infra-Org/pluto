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

/** Applies an approved quota change; params are requester-supplied, so validated here. */
export function createQuotaSetAction(deps: {
  groupsOf: (userRef: string) => Promise<string[]>;
  isAdmin: (userRef: string) => Promise<boolean>;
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
    await deps.putQuota({ ...params, updatedBy: `request:${request.id}` });
  };
}
