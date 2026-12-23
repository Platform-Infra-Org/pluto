import { ReactNode, useEffect, useState } from 'react';
import { Link, SidebarPage } from '@backstage/core-components';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import { useApiHolder } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import EditOutlinedIcon from '@material-ui/icons/EditOutlined';
import { Navigate, useLocation } from 'react-router-dom';
import { MaintenanceGate } from './MaintenanceGate';
import { useIsAdmin } from './useIsAdmin';
import { usePlutoLanguage } from './language';

const LAST_NON_FORM_PATH_KEY = 'pluto:last-non-template-form-path';
const TEMPLATE_FORM_PREFIX = '/create/templates/';
const OLD_TEMPLATE_LISTS = new Set(['/create', '/create/templates']);

export function isTemplateForm(pathname: string) {
  const normalized = pathname.replace(/\/+$/, '');
  return (
    normalized.startsWith(TEMPLATE_FORM_PREFIX) &&
    normalized.slice(TEMPLATE_FORM_PREFIX.length).split('/').filter(Boolean)
      .length >= 2
  );
}

function returnPathFromStorage() {
  try {
    const path = window.sessionStorage.getItem(LAST_NON_FORM_PATH_KEY);
    if (
      path?.startsWith('/') &&
      !path.startsWith('//') &&
      !isTemplateForm(path.split(/[?#]/, 1)[0])
    ) {
      return path;
    }
  } catch {
    // The fallback keeps the return action available if browser storage is disabled.
  }
  return '/request-catalog';
}

/**
 * The template's name as the page's one visible h1; the scaffolder only shows
 * it as a card title. Read through the API holder so a page without the
 * catalog API (tests) still gets the name from the path rather than throwing.
 */
function TemplateFormTitle({ pathname }: { pathname: string }) {
  const [namespace, name] = pathname
    .slice(TEMPLATE_FORM_PREFIX.length)
    .split('/');
  const catalog = useApiHolder().get(catalogApiRef);
  const [title, setTitle] = useState<string>();
  useEffect(() => {
    let live = true;
    setTitle(undefined);
    const done = (value: string) => live && setTitle(value);
    if (!catalog) done(name);
    else
      catalog
        .getEntityByRef({ kind: 'template', namespace, name })
        .then(e => done(e?.metadata.title ?? name))
        .catch(() => done(name));
    return () => {
      live = false;
    };
  }, [catalog, namespace, name]);
  return title ? (
    <h1 className="sc-h1 sc-template-title" dir="auto">
      {title}
    </h1>
  ) : null;
}

function TemplateFormReturnLink() {
  const location = useLocation();
  const isAdmin = useIsAdmin();
  const { t } = usePlutoLanguage();
  const selectedTemplate = isTemplateForm(location.pathname);

  useEffect(() => {
    if (selectedTemplate) return;
    try {
      window.sessionStorage.setItem(
        LAST_NON_FORM_PATH_KEY,
        `${location.pathname}${location.search}${location.hash}`,
      );
    } catch {
      // Returning to the Request Catalog remains available as the fallback.
    }
  }, [location.hash, location.pathname, location.search, selectedTemplate]);

  // The old scaffolder template list is replaced by the request catalog. A
  // search link (Home's join/create project) still needs the list itself.
  if (
    !location.search &&
    OLD_TEMPLATE_LISTS.has(location.pathname.replace(/\/+$/, ''))
  )
    return <Navigate to="/request-catalog" replace />;
  if (!selectedTemplate) return null;

  const returnPath = returnPathFromStorage();
  const label = t('Back to previous page');

  return (
    <div className="sc sc-template-return-wrap">
      <div className="sc-template-return-actions">
        <Link
          to={returnPath}
          className="sc-btn sc-btn-outline sc-template-return"
        >
          <ArrowBackIcon aria-hidden="true" fontSize="small" />
          <span>{label}</span>
        </Link>
        {isAdmin === true && (
          <Link
            to="/create/edit"
            className="sc-btn sc-btn-outline sc-template-editor-btn"
          >
            <EditOutlinedIcon aria-hidden="true" fontSize="small" />
            <span>{t('Template Editor')}</span>
          </Link>
        )}
      </div>
      <TemplateFormTitle pathname={location.pathname} />
    </div>
  );
}

/**
 * The app shell: nav plus content, content alone gated by maintenance mode.
 *
 * This is what `theme.tsx`'s `app/layout` override renders in place of the
 * built-in one — extracted to its own component so the composition itself
 * (nav survives when the gate swaps in the maintenance page) is unit
 * testable without reaching into Backstage's opaque extension internals. See
 * `theme.tsx` for why `app/layout` is overridden at all rather than wrapping
 * `app/root`'s `children` with AppRootWrapperBlueprint.
 */
export function AppLayoutContent({
  nav,
  content,
}: {
  nav: ReactNode;
  content: ReactNode;
}) {
  const { t } = usePlutoLanguage();
  return (
    <SidebarPage>
      <a href="#platform-page-content" className="sc-skip-link">
        {t('Skip to content')}
      </a>
      {nav}
      <div id="platform-page-content" tabIndex={-1}>
        <MaintenanceGate>
          <TemplateFormReturnLink />
          {content}
        </MaintenanceGate>
      </div>
    </SidebarPage>
  );
}
