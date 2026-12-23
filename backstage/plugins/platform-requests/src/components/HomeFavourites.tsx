import { useEffect, useState } from 'react';
import { Link } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import { parseEntityRef } from '@backstage/catalog-model';
import { Card, usePlutoLanguage } from '@internal/plugin-platform-ui';
import { useCatalogNamespace } from '../useCatalogNamespace';

interface Favourite {
  ref: string;
  name: string;
  title: string;
  namespace: string;
}

/**
 * Templates the user has starred.
 *
 * Nothing here stores anything: the star already sits on every template card
 * at /create and writes through starredEntitiesApi, which is the same
 * per-user store the rest of this page reads. Only the reading was missing.
 */
export function FavouriteTemplates({ max }: { max: number }) {
  const { t } = usePlutoLanguage();
  const catalog = useApi(catalogApiRef);
  const defaultNamespace = useCatalogNamespace();
  const { starredEntities } = useStarredEntities();
  const [rows, setRows] = useState<Favourite[]>();

  useEffect(() => {
    const refs = [...starredEntities].filter(r =>
      r.toLowerCase().startsWith('template:'),
    );
    if (refs.length === 0) {
      setRows([]);
      return;
    }
    catalog
      .getEntitiesByRefs({
        entityRefs: refs,
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.title',
        ],
      })
      .then(({ items }) => {
        setRows(
          items.flatMap((e, i) => {
            // A starred template that has since been deleted comes back
            // undefined. Dropping it beats rendering a link to nothing.
            if (!e) return [];
            const { name, namespace } = parseEntityRef(refs[i]);
            return [
              {
                ref: refs[i],
                name: e.metadata.name ?? name,
                title: e.metadata.title ?? e.metadata.name ?? name,
                // The entity's own namespace first; the configured one only
                // when metadata omits it, so a deployment that moved off
                // `default` does not still get `default` here.
                namespace:
                  e.metadata.namespace ?? namespace ?? defaultNamespace,
              },
            ];
          }),
        );
      })
      .catch(() => setRows([]));
  }, [catalog, starredEntities, defaultNamespace]);

  if (!rows?.length) return null;

  return (
    <Card className="sc-request-favourite-card">
      <div className="sc-card-h">
        <h2 className="sc-card-title">{t('Favourite request templates')}</h2>
      </div>
      <ul className="sc-card-b sc-request-favourite-list">
        {rows.slice(0, max).map(f => (
          <li key={f.ref}>
            <Link
              to={`/create/templates/${f.namespace}/${f.name}`}
              className="sc-action"
            >
              <span className="sc-action-l">
                <bdi dir="auto" translate="no">
                  {f.title}
                </bdi>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
