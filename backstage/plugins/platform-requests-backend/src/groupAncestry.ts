import { AuthService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';

/** How far up the group tree to walk; real trees are a handful deep. */
const MAX_DEPTH = 10;

/**
 * Direct group refs plus every ancestor group, walking `childOf` up through the
 * catalog. Matches what `ownershipEntityRefs` carries on this stack (nested
 * Keycloak->LDAP groups), so `quota:set` agrees with the config API's
 * membership check: whoever sees a project there can have a change applied.
 */
export function createAncestorGroups(deps: {
  catalog: CatalogService;
  auth: AuthService;
}) {
  const { catalog, auth } = deps;
  return async (direct: string[]): Promise<string[]> => {
    const seen = new Set(direct);
    let frontier = [...seen];
    for (let depth = 0; depth < MAX_DEPTH && frontier.length; depth++) {
      const { items } = await catalog.getEntitiesByRefs(
        { entityRefs: frontier, fields: ['relations'] },
        { credentials: await auth.getOwnServiceCredentials() },
      );
      frontier = [];
      for (const r of items.flatMap(e => e?.relations ?? [])) {
        if (r.type === 'childOf' && !seen.has(r.targetRef)) {
          seen.add(r.targetRef);
          frontier.push(r.targetRef);
        }
      }
    }
    return [...seen];
  };
}
