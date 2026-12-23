import { useMemo } from 'react';
import { Link, useLocation, useResolvedPath } from 'react-router-dom';
import {
  BreadcrumbEntry,
  PageLayout,
  PageLayoutProps,
  useBreadcrumbEntries,
} from '@backstage/frontend-plugin-api';
import { SwappableComponentBlueprint } from '@backstage/plugin-app-react';
import { isTemplateForm } from './AppLayoutContent';
import { usePlutoLanguage } from './language';

/** The tab whose href is the longest prefix of the path; tabs match by prefix. */
export function activeTab(pathname: string, hrefs: string[]) {
  return hrefs
    .filter(h => pathname === h || pathname.startsWith(`${h}/`))
    .sort((a, b) => b.length - a.length)[0];
}

/**
 * Page › tab › item: the item is a page of its own, so it offers the way back
 * up — unless that is one of the page's tabs, which the tab bar already links.
 */
export function backCrumb<T extends { href: string }>(
  crumbs: T[],
  tabHrefs: string[],
): T | undefined {
  const parent = crumbs.length >= 3 ? crumbs[crumbs.length - 2] : undefined;
  return parent && !tabHrefs.includes(parent.href) ? parent : undefined;
}

/**
 * Every page's header, in place of Backstage's PluginHeader. The sidebar
 * already says where you are and most pages title themselves, so the old row
 * of icon + title link said it a third time. What it carried that nothing else
 * does stays, in one bar: a way back up from a nested page, the page's tabs and
 * its actions. A page with none of those gets no bar at all.
 *
 * PluginHeader also measured itself with a ResizeObserver and wrote the height
 * onto :root, so dragging the sidebar resized it inside its own observer
 * callback: the "ResizeObserver loop" error. Nothing here is measured.
 */
export function PlatformPageLayout({
  title,
  noHeader,
  titleLink,
  headerActions,
  tabs,
  children,
}: PageLayoutProps) {
  const { pathname } = useLocation();
  const parentPath = useResolvedPath('.').pathname.replace(/\/$/, '');
  const { items: crumbs } = useBreadcrumbEntries();
  const { isHebrew, t } = usePlutoLanguage();
  const resolvedTabs = useMemo(
    () =>
      tabs?.map(tab => ({
        ...tab,
        href: tab.href.startsWith('/')
          ? tab.href
          : `${parentPath}/${tab.href}`.replace(/\/{2,}/g, '/'),
      })),
    [tabs, parentPath],
  );

  if (noHeader) return <>{children}</>;

  const tabHrefs = resolvedTabs?.map(t => t.href) ?? [];
  const current = activeTab(pathname, tabHrefs);
  // A template form titles itself and has its own way back
  // (AppLayoutContent), so the hidden h1 and the back crumb would repeat them.
  const templateForm = isTemplateForm(pathname);
  const back = templateForm ? undefined : backCrumb(crumbs, tabHrefs);
  const actions = headerActions?.filter(Boolean) ?? [];
  // Template request forms replace the scaffolder tab bar with their own
  // top action row (Back button + admin-only Template Editor button).
  const bar =
    !isTemplateForm(pathname) &&
    Boolean(back || resolvedTabs?.length || actions.length);

  const content = (
    <>
      {/* The sidebar names the page for sighted users; this names it for
          everyone else, as PluginHeader's hidden h1 did. */}
      {title && !templateForm && <h1 className="sc-sr-only">{title}</h1>}
      {bar && (
        <div className="sc sc-page-bar">
          {back && (
            <Link to={back.href} className="sc-page-back">
              <span className="sc-directional-arrow" aria-hidden="true">
                ‹
              </span>{' '}
              <bdi dir="auto">{t(back.label)}</bdi>
            </Link>
          )}
          {resolvedTabs?.length ? (
            <nav
              className="sc-tabs"
              aria-label={
                title
                  ? isHebrew
                    ? `מדורי ${t(title)}`
                    : `${title} sections`
                  : t('Sections')
              }
            >
              {resolvedTabs.map(tab => (
                <Link
                  key={tab.id}
                  to={tab.href}
                  className={`sc-tab${tab.href === current ? ' active' : ''}`}
                  aria-current={tab.href === current ? 'page' : undefined}
                >
                  {t(tab.label)}
                </Link>
              ))}
            </nav>
          ) : null}
          {actions.length > 0 && (
            <div className="sc-page-actions">{actions}</div>
          )}
        </div>
      )}
      {children}
    </>
  );

  return title ? (
    <BreadcrumbEntry
      entry={{ label: title, href: titleLink ?? (parentPath || '/') }}
    >
      {content}
    </BreadcrumbEntry>
  ) : (
    content
  );
}

/** Swaps the app's `core-page-layout` for the one above. */
export const pageLayout = SwappableComponentBlueprint.make({
  name: 'core-page-layout',
  params: define =>
    define({ component: PageLayout, loader: () => PlatformPageLayout }),
});
