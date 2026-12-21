import type { Request } from './index';
import { normalizeEntityRef } from './refs';

type CleanupOwnership = Pick<
  Request,
  'cleanupTargets' | 'resourceOwnerRefs' | 'cleanupRequestGroup'
>;
const projectGroups = (refs: readonly string[]) =>
  refs
    .map(ref => normalizeEntityRef(ref, 'Group'))
    .filter(ref => ref.startsWith('group:'));
const rootProjects = (request: CleanupOwnership): string[][] =>
  request.cleanupTargets?.length
    ? request.cleanupTargets.map(target =>
        projectGroups(target.resourceOwnerRefs),
      )
    : [projectGroups(request.resourceOwnerRefs ?? [])];

/** Groups that can see a whole cleanup without belonging to another project. */
export function cleanupOwnerGroups(request: CleanupOwnership): string[] {
  if (request.cleanupRequestGroup)
    return projectGroups([request.cleanupRequestGroup]);
  const roots = rootProjects(request);
  return [...new Set(roots[0])].filter(ref =>
    roots.every(root => root.includes(ref)),
  );
}

/** Project ownership comes from Resource spec.owner/ownedBy, never Template ownership or CREATE requester. */
export function mayAccessCleanup(
  request: Pick<
    Request,
    | 'cleanupKey'
    | 'cleanupTargets'
    | 'resourceOwnerRefs'
    | 'cleanupRequestGroup'
  >,
  groups: readonly string[],
  _actor?: string,
  isAdmin = false,
): boolean {
  if (!request.cleanupKey || isAdmin) return true;
  const memberships = new Set(projectGroups(groups));
  if (request.cleanupRequestGroup)
    return memberships.has(
      normalizeEntityRef(request.cleanupRequestGroup, 'Group'),
    );
  return rootProjects(request).every(root =>
    root.some(ref => memberships.has(ref)),
  );
}
