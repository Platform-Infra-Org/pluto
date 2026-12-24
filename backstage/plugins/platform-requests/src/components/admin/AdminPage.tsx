import { Route, Routes } from 'react-router-dom';
import { Link, Navigate } from 'react-router-dom';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import {
  CardHeader,
  isQuotaEnabled,
  Page,
  PageHeader,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { CoordinatesPage } from './CoordinatesPage';
import { QuotasPage } from './QuotasPage';
import { MaintenancePage } from './MaintenancePage';
import { AiChatAdminPage } from './AiChatAdminPage';
import { SidebarPage } from './SidebarPage';

type Section = {
  title: string;
  description: string;
  links: { label: string; to: string }[];
};

/**
 * The admin screens, grouped the way a settings hub groups them: a card per
 * area, a line on what it covers, a link per screen. Operator tools that keep
 * their own nav entries are linked here too, so this page is the one place
 * that lists everything an admin can reach.
 */
const SECTIONS: Section[] = [
  {
    title: 'Infrastructure config',
    description:
      'Coordinates, cascading config and naming tokens served at /api/config',
    links: [
      { label: 'Coordinates', to: '/admin/coordinates' },
      { label: 'Quota management', to: '/admin/quotas' },
    ],
  },
  {
    title: 'Platform',
    description: 'Platform-wide switches',
    links: [
      { label: 'Maintenance mode', to: '/admin/maintenance' },
      { label: 'AI assistant', to: '/admin/ai-chat' },
      { label: 'Sidebar visibility', to: '/admin/sidebar' },
    ],
  },
  {
    title: 'Operator tools',
    description: 'Catalog and frontend tooling for platform operators',
    links: [
      { label: 'API explorer', to: '/api-docs' },
      { label: 'Register existing component', to: '/catalog-import' },
      { label: 'App visualizer', to: '/admin/visualizer' },
    ],
  },
];

function AdminHub() {
  const { t } = usePlutoLanguage();
  const quota = isQuotaEnabled(useApi(configApiRef));
  return (
    <Page>
      <PageHeader
        title={t('Admin settings')}
        subtitle={t('Platform settings and operator tools')}
      />
      <div className="sc-settings-grid">
        {SECTIONS.map(s => {
          const id = `admin-${s.title.toLowerCase().replace(/\W+/g, '-')}`;
          return (
            <section
              key={t(s.title)}
              className="sc-card sc-settings-card"
              aria-labelledby={id}
            >
              <CardHeader
                title={<span id={id}>{t(s.title)}</span>}
                description={t(s.description)}
              />
              <ul className="sc-settings-links">
                {s.links
                  .filter(l => quota || l.to !== '/admin/quotas')
                  .map(l => (
                    <li key={l.to}>
                      <Link to={l.to}>{t(l.label)}</Link>
                    </li>
                  ))}
              </ul>
            </section>
          );
        })}
      </div>
    </Page>
  );
}

/** Admin, mounted at /admin/*. Shown in the nav to platform admins only. */
export function AdminPage() {
  const quota = isQuotaEnabled(useApi(configApiRef));
  return (
    <Routes>
      <Route index element={<AdminHub />} />
      <Route path="coordinates" element={<CoordinatesPage />} />
      <Route
        path="quotas"
        element={quota ? <QuotasPage /> : <Navigate to="/admin" replace />}
      />
      <Route path="maintenance" element={<MaintenancePage />} />
      <Route path="ai-chat" element={<AiChatAdminPage />} />
      <Route path="sidebar" element={<SidebarPage />} />
    </Routes>
  );
}
