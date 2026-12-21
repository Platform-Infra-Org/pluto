import { ReactNode, useEffect } from 'react';
import { Link, SidebarPage } from '@backstage/core-components';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import { Navigate, useLocation } from 'react-router-dom';
import { MaintenanceGate } from './MaintenanceGate';
import { SettingsNavigation } from './SettingsNavigation';
import { usePlutoLanguage } from './language';

const LAST_NON_FORM_PATH_KEY = 'pluto:last-non-template-form-path';
const TEMPLATE_FORM_PREFIX = '/create/templates/';
const OLD_TEMPLATE_LISTS = new Set(['/create', '/create/templates']);

function isTemplateForm(pathname: string) {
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

function TemplateFormReturnLink() {
  const location = useLocation();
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
    <div className="sc-template-return-wrap">
      <Link
        to={returnPath}
        className="sc-btn sc-btn-outline sc-template-return"
      >
        <ArrowBackIcon aria-hidden="true" fontSize="small" />
        <span>{label}</span>
      </Link>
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
  return (
    <SidebarPage>
      <a href="#platform-page-content" className="sc-skip-link">
        Skip to content
      </a>
      {nav}
      <SettingsNavigation />
      <div id="platform-page-content" tabIndex={-1}>
        <MaintenanceGate>
          <TemplateFormReturnLink />
          {content}
        </MaintenanceGate>
      </div>
    </SidebarPage>
  );
}
