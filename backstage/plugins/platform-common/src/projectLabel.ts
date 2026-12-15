/**
 * How a project (a catalog group) is named on screen. Project groups follow
 * the directory convention `PLATFORM_<name>`; the prefix says nothing to the
 * person reading, so it is dropped. Only for display: the group name itself
 * is what is stored and sent.
 */
export function projectLabel(group: string): string {
  return group.replace(/^PLATFORM_/i, '').trim() || group;
}
