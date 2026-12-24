import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { Navigate, useLocation } from 'react-router-dom';
import AppsIcon from '@material-ui/icons/Apps';
import CloudQueueIcon from '@material-ui/icons/CloudQueue';
import GroupWorkIcon from '@material-ui/icons/GroupWork';
import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import StorageIcon from '@material-ui/icons/Storage';
import AddCircleOutlineIcon from '@material-ui/icons/AddCircleOutline';
import DeleteOutlineIcon from '@material-ui/icons/DeleteOutline';
import ChevronRightIcon from '@material-ui/icons/ChevronRight';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import {
  Page,
  PageHeader,
  usePlutoLanguage,
  formatCount,
} from '@internal/plugin-platform-ui';

type Operation = 'create' | 'delete';
type Category = string;
type CategoryInfo = {
  label: string;
  description: string;
  icon: typeof AppsIcon;
};
type TemplateEntry = {
  entity: Entity;
  category: Category;
  categoryLabel: string;
  resourceKey: string;
  resourceLabel: string;
  operation?: Operation;
  classified: boolean;
};

const CATEGORY_INFO: Record<string, CategoryInfo> = {
  vm: {
    label: 'Virtual machines',
    description: 'Provision and manage virtual machine resources.',
    icon: CloudQueueIcon,
  },
  db: {
    label: 'Databases',
    description: 'Create and manage database services.',
    icon: StorageIcon,
  },
  ad: {
    label: 'Directory & access',
    description: 'Manage groups, users, and directory access.',
    icon: GroupWorkIcon,
  },
  general: {
    label: 'General',
    description: 'Platform requests that span multiple resource types.',
    icon: AppsIcon,
  },
  other: {
    label: 'Other',
    description: 'Templates with missing or unrecognized category tags.',
    icon: HelpOutlineIcon,
  },
};

const CATEGORY_ORDER = ['vm', 'db', 'ad', 'general'];
const OTHER_CATEGORY = 'other';
const RESERVED_TAGS = new Set([
  'create',
  'delete',
  ...CATEGORY_ORDER,
  OTHER_CATEGORY,
]);
const humanize = (value: string) =>
  value.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const categoryLabelFor = (value: string) =>
  value.length <= 3 ? value.toLocaleUpperCase() : humanize(value);
const categoryKey = (value?: string) =>
  value
    ?.trim()
    .toLocaleLowerCase()
    .replace(/[\s_]+/g, '-') || undefined;

function entryFor(entity: Entity): TemplateEntry {
  const tags = Array.isArray(entity.metadata.tags)
    ? entity.metadata.tags.filter(
        (tag): tag is string => typeof tag === 'string',
      )
    : [];
  const operation = tags[0]?.trim().toLowerCase();
  const rawCategory = tags[1]?.trim();
  const normalizedCategory = categoryKey(rawCategory);
  const rawResource = tags[2]?.trim().toLowerCase();
  const validOperation =
    operation === 'create' || operation === 'delete'
      ? (operation as Operation)
      : undefined;
  const validCategory =
    normalizedCategory && normalizedCategory !== OTHER_CATEGORY
      ? normalizedCategory
      : undefined;
  const validResource =
    Boolean(rawResource) && !RESERVED_TAGS.has(rawResource ?? '');
  const classified = Boolean(validOperation && validCategory && validResource);
  const category: Category = classified ? validCategory! : OTHER_CATEGORY;
  const categoryLabel =
    category === OTHER_CATEGORY
      ? CATEGORY_INFO[OTHER_CATEGORY].label
      : CATEGORY_INFO[category]?.label ??
        categoryLabelFor(rawCategory ?? category);
  const resourceKey = classified
    ? rawResource!
    : `template:${entity.metadata.namespace ?? 'default'}/${
        entity.metadata.name
      }`;
  const resourceLabel = classified
    ? humanize(rawResource!)
    : entity.metadata.title?.trim() || humanize(entity.metadata.name);
  return {
    entity,
    category,
    categoryLabel,
    resourceKey,
    resourceLabel,
    operation: classified ? validOperation : undefined,
    classified,
  };
}

const templateHref = (entry: TemplateEntry) =>
  `/create/templates/${encodeURIComponent(
    entry.entity.metadata.namespace ?? 'default',
  )}/${encodeURIComponent(entry.entity.metadata.name)}`;

function CatalogCategoryTitle({ label }: { label: string }) {
  const { t } = usePlutoLanguage();
  return <bdi dir="auto">{t(label)}</bdi>;
}

function templateDescription(entity: Entity, t: (text: string) => string) {
  const { namespace = 'default', name, description } = entity.metadata;
  return namespace === 'default' && name === 'drop-hidden-demo'
    ? t('Try automatic and manual IP assignment. The demo only logs the request.')
    : description;
}

function CatalogCard({
  to,
  icon,
  title,
  description,
  count,
  tone = '',
}: {
  to: string;
  icon: ReactNode;
  title: ReactNode;
  description?: string;
  count?: number;
  tone?: string;
}) {
  const { isHebrew, locale } = usePlutoLanguage();
  return (
    <Link className={`sc-request-catalog-card ${tone}`} to={to}>
      <span className="sc-request-catalog-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="sc-request-catalog-card-copy">
        <span className="sc-request-catalog-card-title">{title}</span>
        {description && (
          <span className="sc-request-catalog-card-description">
            {description}
          </span>
        )}
      </span>
      {count !== undefined && (
        <span className="sc-request-catalog-count">
          {formatCount(
            count,
            isHebrew,
            {
              enOne: 'request',
              enMany: 'requests',
              heOne: 'בקשה אחת',
              heMany: 'בקשות',
            },
            locale,
          )}
        </span>
      )}
      <ChevronRightIcon
        className="sc-request-catalog-chevron"
        aria-hidden="true"
      />
    </Link>
  );
}

export function RequestCatalogPage() {
  const { t } = usePlutoLanguage();
  const catalog = useApi(catalogApiRef);
  const [entries, setEntries] = useState<TemplateEntry[]>();
  const [loadError, setLoadError] = useState(false);
  const location = useLocation();
  const params = useMemo(
    () => new URLSearchParams(location.search),
    [location.search],
  );

  useEffect(() => {
    let live = true;
    catalog
      .getEntities({ filter: { kind: 'Template' } })
      .then(({ items }) => {
        if (live) setEntries(items.map(entryFor));
      })
      .catch(() => {
        if (live) setLoadError(true);
      });
    return () => {
      live = false;
    };
  }, [catalog]);

  const requestedCategory = params.get('category');
  const categories = useMemo(() => {
    const byKey = new Map<
      Category,
      { key: Category; label: string; count: number }
    >();
    for (const entry of entries ?? []) {
      const current = byKey.get(entry.category);
      if (current) {
        current.count += 1;
      } else {
        byKey.set(entry.category, {
          key: entry.category,
          label: entry.categoryLabel,
          count: 1,
        });
      }
    }
    return [...byKey.values()].sort((a, b) => {
      const aOrder = CATEGORY_ORDER.indexOf(a.key);
      const bOrder = CATEGORY_ORDER.indexOf(b.key);
      if (a.key === OTHER_CATEGORY) return 1;
      if (b.key === OTHER_CATEGORY) return -1;
      if (aOrder !== -1 || bOrder !== -1) {
        if (aOrder === -1) return 1;
        if (bOrder === -1) return -1;
        return aOrder - bOrder;
      }
      return a.label.localeCompare(b.label);
    });
  }, [entries]);
  const category =
    categories.find(item => item.key === requestedCategory)?.key ?? null;
  const resourceKey = params.get('resource');
  const operation = params.get('operation') as Operation | null;
  const categoryEntries = useMemo(
    () => (entries ?? []).filter(entry => entry.category === category),
    [entries, category],
  );
  const resources = useMemo(() => {
    const grouped = new Map<string, TemplateEntry[]>();
    for (const entry of categoryEntries) {
      grouped.set(entry.resourceKey, [
        ...(grouped.get(entry.resourceKey) ?? []),
        entry,
      ]);
    }
    return [...grouped.entries()]
      .map(([key, group]) => ({
        key,
        entries: group,
        label: group[0].resourceLabel,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [categoryEntries]);
  const selectedResource = resources.find(item => item.key === resourceKey);
  const selectedTemplates = (selectedResource?.entries ?? []).filter(
    entry => entry.operation === operation,
  );

  const urlFor = (next: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    Object.entries(next).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    return `/request-catalog${query.size ? `?${query.toString()}` : ''}`;
  };
  const currentCategory = categories.find(item => item.key === category);
  // One step back: template picker (multi-template op) -> resources -> categories.
  let backTo: string | undefined;
  if (category && !resourceKey) backTo = '/request-catalog';
  else if (category) backTo = urlFor({ category });

  return (
    <Page>
      <div className="sc-request-catalog">
        {backTo && (
          <Link
            to={backTo}
            className="sc-btn sc-btn-outline sc-template-return"
          >
            <ArrowBackIcon aria-hidden="true" fontSize="small" />
            <span>{t('Back to previous page')}</span>
          </Link>
        )}
        <PageHeader
          title={t('New request')}
          subtitle={t(
            'Choose a category, then select Create or Delete on the resource you need.',
          )}
        />

        {(() => {
          if (loadError)
            return (
              <div className="sc-request-catalog-state" role="alert">
                {t(
                  'Could not load request templates. Check your connection and try again.',
                )}
              </div>
            );
          if (!entries)
            return (
              <div className="sc-request-catalog-state" role="status">
                {t('Loading request categories…')}
              </div>
            );
          if (!category)
            return (
              <>
                <h2 className="sc-request-catalog-section-title">
                  {t('Browse categories')}
                </h2>
                {categories.length ? (
                  <div className="sc-request-catalog-grid">
                    {categories.map(item => {
                      const info = CATEGORY_INFO[item.key];
                      const Icon = info?.icon ?? AppsIcon;
                      return (
                        <CatalogCard
                          key={item.key}
                          to={urlFor({ category: item.key })}
                          icon={<Icon />}
                          title={<CatalogCategoryTitle label={item.label} />}
                          description={t(
                            info?.description ??
                              'Templates tagged with this category.',
                          )}
                          count={item.count}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div className="sc-request-catalog-state">
                    {t('No request templates are available in this category.')}
                  </div>
                )}
              </>
            );
          if (!resourceKey) {
            const CategoryIcon = CATEGORY_INFO[category]?.icon ?? AppsIcon;
            return (
              <>
                <div className="sc-request-catalog-step-heading">
                  <div>
                    <p className="sc-request-catalog-eyebrow">
                      {currentCategory && (
                        <CatalogCategoryTitle label={currentCategory.label} />
                      )}
                    </p>
                    <h2 className="sc-request-catalog-section-title">
                      {t('Choose a resource and action')}
                    </h2>
                  </div>
                  <span className="sc-request-catalog-step">
                    {t('Step 2 of 2')}
                  </span>
                </div>
                {resources.length ? (
                  <div className="sc-request-catalog-grid">
                    {resources.map(resource => {
                      const isBuiltIn = resource.label === 'Change quota';
                      const displayLabel = isBuiltIn
                        ? t(resource.label)
                        : resource.label;
                      const createMatches = resource.entries.filter(
                        entry => entry.operation === 'create',
                      );
                      const deleteMatches = resource.entries.filter(
                        entry => entry.operation === 'delete',
                      );
                      const unclassified = resource.entries.filter(
                        entry => !entry.classified,
                      );
                      const singleDescription =
                        resource.entries.length === 1
                          ? templateDescription(resource.entries[0].entity, t)
                          : undefined;
                      const description =
                        category === OTHER_CATEGORY
                          ? singleDescription ||
                            t('Template needs classification')
                          : singleDescription;

                      return (
                        <article
                          key={resource.key}
                          className={`sc-request-catalog-resource ${
                            category === OTHER_CATEGORY ? 'is-other' : ''
                          }`.trim()}
                        >
                          <div className="sc-request-catalog-resource-head">
                            <span
                              className="sc-request-catalog-icon"
                              aria-hidden="true"
                            >
                              <CategoryIcon />
                            </span>
                            <div className="sc-request-catalog-card-copy">
                              <h3 className="sc-request-catalog-card-title">
                                {isBuiltIn ? (
                                  displayLabel
                                ) : (
                                  <bdi dir="auto" translate="no">
                                    {displayLabel}
                                  </bdi>
                                )}
                              </h3>
                              {description && (
                                <p
                                  className="sc-request-catalog-card-description sc-request-catalog-resource-desc"
                                  dir="auto"
                                >
                                  {description}
                                </p>
                              )}
                            </div>
                            {category === OTHER_CATEGORY && (
                              <span className="sc-request-catalog-tag">
                                {t('Unclassified')}
                              </span>
                            )}
                          </div>
                          <div className="sc-request-catalog-resource-actions">
                            {createMatches.length > 0 && (
                              <Link
                                to={
                                  createMatches.length === 1
                                    ? templateHref(createMatches[0])
                                    : urlFor({
                                        category,
                                        resource: resource.key,
                                        operation: 'create',
                                      })
                                }
                                className="sc-btn sc-btn-primary sc-request-catalog-action-btn"
                                aria-label={`${t('Create')} ${displayLabel}`}
                              >
                                <AddCircleOutlineIcon aria-hidden="true" />
                                <span>{t('Create')}</span>
                                {createMatches.length > 1 && (
                                  <span className="sc-request-catalog-action-count">
                                    ({createMatches.length})
                                  </span>
                                )}
                              </Link>
                            )}
                            {deleteMatches.length > 0 && (
                              <Link
                                to={
                                  deleteMatches.length === 1
                                    ? templateHref(deleteMatches[0])
                                    : urlFor({
                                        category,
                                        resource: resource.key,
                                        operation: 'delete',
                                      })
                                }
                                className="sc-btn sc-btn-outline sc-btn-danger sc-request-catalog-action-btn"
                                aria-label={`${t('Delete')} ${displayLabel}`}
                              >
                                <DeleteOutlineIcon aria-hidden="true" />
                                <span>{t('Delete')}</span>
                                {deleteMatches.length > 1 && (
                                  <span className="sc-request-catalog-action-count">
                                    ({deleteMatches.length})
                                  </span>
                                )}
                              </Link>
                            )}
                            {unclassified.length > 0 && (
                              <Link
                                to={
                                  unclassified.length === 1
                                    ? templateHref(unclassified[0])
                                    : urlFor({
                                        category,
                                        resource: resource.key,
                                      })
                                }
                                className="sc-btn sc-btn-outline sc-request-catalog-action-btn"
                                aria-label={`${t('Open')} ${displayLabel}`}
                              >
                                <span>{t('Open')}</span>
                                <ChevronRightIcon
                                  className="sc-request-catalog-chevron"
                                  aria-hidden="true"
                                />
                              </Link>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="sc-request-catalog-state">
                    {t('No request templates are available in this category.')}
                  </div>
                )}
              </>
            );
          }
          if (!selectedResource)
            return (
              <div className="sc-request-catalog-state">
                {t('That resource is no longer available.')}
              </div>
            );
          // Category + resource + operation identify a single destination when
          // exactly one template matches; avoid making users choose it again.
          if (operation && selectedTemplates.length === 1)
            return <Navigate to={templateHref(selectedTemplates[0])} replace />;
          if (!operation)
            return (
              <>
                <div className="sc-request-catalog-step-heading">
                  <div>
                    <p className="sc-request-catalog-eyebrow">
                      {currentCategory && (
                        <CatalogCategoryTitle label={currentCategory.label} />
                      )}
                    </p>
                    <h2 className="sc-request-catalog-section-title">
                      {selectedResource.label === 'Change quota' ? (
                        t(selectedResource.label)
                      ) : (
                        <bdi dir="auto" translate="no">
                          {selectedResource.label}
                        </bdi>
                      )}
                    </h2>
                    <p className="sc-request-catalog-help">
                      {t('What would you like to do?')}
                    </p>
                  </div>
                  <span className="sc-request-catalog-step">
                    {t('Step 3 of 3')}
                  </span>
                </div>
                {selectedResource.entries.some(entry => !entry.classified) ? (
                  <div className="sc-request-catalog-unclassified" role="note">
                    {t(
                      'This template has incomplete or unrecognized tags, so Pluto cannot reliably label it Create or Delete. Choose a template below to continue.',
                    )}
                  </div>
                ) : null}
                <div className="sc-request-catalog-grid sc-request-catalog-actions">
                  {(['create', 'delete'] as Operation[]).map(action => {
                    const matches = selectedResource.entries.filter(
                      entry => entry.operation === action,
                    );
                    if (!matches.length) return null;
                    const Icon =
                      action === 'create'
                        ? AddCircleOutlineIcon
                        : DeleteOutlineIcon;
                    return (
                      <CatalogCard
                        key={action}
                        to={
                          matches.length === 1
                            ? templateHref(matches[0])
                            : urlFor({
                                category,
                                resource: resourceKey,
                                operation: action,
                              })
                        }
                        icon={<Icon />}
                        title={t(action === 'create' ? 'Create' : 'Delete')}
                        description={
                          action === 'create'
                            ? t('Submit a new resource request.')
                            : t('Request removal of a resource.')
                        }
                        count={matches.length}
                        tone={action === 'delete' ? 'is-delete' : 'is-create'}
                      />
                    );
                  })}
                  {selectedResource.entries.some(
                    entry => !entry.classified,
                  ) && (
                    <div className="sc-request-catalog-template-list">
                      {selectedResource.entries
                        .filter(entry => !entry.classified)
                        .map(entry => {
                          const rawTitle =
                            entry.entity.metadata.title ||
                            humanize(entry.entity.metadata.name);
                          return (
                            <Link
                              key={entry.entity.metadata.uid}
                              to={templateHref(entry)}
                              className="sc-request-catalog-template"
                            >
                              <span>
                                {rawTitle === 'Change quota' ? (
                                  t(rawTitle)
                                ) : (
                                  <bdi dir="auto" translate="no">
                                    {rawTitle}
                                  </bdi>
                                )}
                              </span>
                              <span className="sc-request-catalog-tag">
                                {t('Unclassified')}
                              </span>
                              <ChevronRightIcon
                                className="sc-request-catalog-chevron"
                                aria-hidden="true"
                              />
                            </Link>
                          );
                        })}
                    </div>
                  )}
                </div>
              </>
            );
          return (
            <>
              <div className="sc-request-catalog-step-heading">
                <div>
                  <p className="sc-request-catalog-eyebrow">
                    {selectedResource.label === 'Change quota' ? (
                      t(selectedResource.label)
                    ) : (
                      <bdi dir="auto" translate="no">
                        {selectedResource.label}
                      </bdi>
                    )}
                  </p>
                  <h2 className="sc-request-catalog-section-title">
                    {t(
                      operation === 'create'
                        ? 'Choose a Create request'
                        : 'Choose a Delete request',
                    )}
                  </h2>
                </div>
              </div>
              <div className="sc-request-catalog-template-list">
                {selectedTemplates.map(entry => {
                  const description = templateDescription(entry.entity, t);
                  return (
                    <Link
                      key={entry.entity.metadata.uid}
                      to={templateHref(entry)}
                      className="sc-request-catalog-template"
                    >
                      <span className="sc-request-catalog-template-copy">
                        <strong>
                          <bdi dir="auto" translate="no">
                            {entry.entity.metadata.title ||
                              humanize(entry.entity.metadata.name)}
                          </bdi>
                        </strong>
                        {description && <span dir="auto">{description}</span>}
                      </span>
                      <span className={`sc-request-catalog-tag ${operation}`}>
                        {t(operation === 'create' ? 'Create' : 'Delete')}
                      </span>
                      <ChevronRightIcon
                        className="sc-request-catalog-chevron"
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
                {!selectedTemplates.length && (
                  <div className="sc-request-catalog-state">
                    {t('No matching request templates are available.')}
                  </div>
                )}
              </div>
            </>
          );
        })()}
      </div>
    </Page>
  );
}
