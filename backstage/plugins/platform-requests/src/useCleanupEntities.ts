import { useEffect, useMemo, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogPath, resourceRef } from '@internal/plugin-platform-common';
import { useCatalogNamespace } from './useCatalogNamespace';

type CatalogMatch = { path: string; title: string };
/** Resolve only existing Resource entities, in one batch, without changing DELETE inputs. */
export function useCleanupEntities(
  ids: string[],
): ReadonlyMap<string, CatalogMatch> {
  const catalog = useApi(catalogApiRef);
  const namespace = useCatalogNamespace();
  const key = useMemo(
    () =>
      [...new Set(ids.filter(id => /^[a-z0-9][a-z0-9_.-]{0,252}$/i.test(id)))]
        .sort()
        .join('\n'),
    [ids],
  );
  const [result, setResult] = useState<{
    key: string;
    namespace: string;
    matches: Map<string, CatalogMatch>;
  }>();
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const names = key.split('\n');
    catalog
      .getEntitiesByRefs({
        entityRefs: names.map(name => resourceRef(namespace, name)),
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.title',
        ],
      })
      .then(({ items }) => {
        if (!live) return;
        const matches = new Map<string, CatalogMatch>();
        items.forEach((entity, index) => {
          if (entity?.kind.toLowerCase() !== 'resource') return;
          matches.set(names[index], {
            path: catalogPath(
              entity.metadata.namespace ?? namespace,
              'resource',
              entity.metadata.name,
            ),
            title: entity.metadata.title ?? entity.metadata.name,
          });
        });
        setResult({ key, namespace, matches });
      })
      .catch(() => {
        if (live) setResult({ key, namespace, matches: new Map() });
      });
    return () => {
      live = false;
    };
  }, [catalog, key, namespace]);
  return result?.key === key && result.namespace === namespace
    ? result.matches
    : new Map();
}
