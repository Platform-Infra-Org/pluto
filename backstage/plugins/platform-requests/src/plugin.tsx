import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import AssignmentIcon from '@material-ui/icons/Assignment';
import DashboardIcon from '@material-ui/icons/Dashboard';
import DataUsageIcon from '@material-ui/icons/DataUsage';
import HomeIcon from '@material-ui/icons/Home';
import StorageIcon from '@material-ui/icons/Storage';
import AddCircleOutlineIcon from '@material-ui/icons/AddCircleOutline';
import VerifiedUserIcon from '@material-ui/icons/VerifiedUser';
import { requestsApiRef, RequestsClient } from './api';
import {
  platformConfigApiRef,
  PlatformConfigClient,
} from './platformConfigApi';
import {
  rootRouteRef,
  homeRouteRef,
  requestRouteRef,
  resourcesRouteRef,
  dashboardRouteRef,
  adminRouteRef,
  quotaRouteRef,
} from './routes';
import { quotaLimitsFormField } from './components/quota/QuotaLimitsField';

const requestsApi = ApiBlueprint.make({
  name: 'requests',
  params: defineParams =>
    defineParams({
      api: requestsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new RequestsClient({ discoveryApi, fetchApi }),
    }),
});

const platformConfigApi = ApiBlueprint.make({
  name: 'platform-config',
  params: defineParams =>
    defineParams({
      api: platformConfigApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new PlatformConfigClient({ discoveryApi, fetchApi }),
    }),
});

const homePage = PageBlueprint.make({
  name: 'home',
  params: {
    path: '/',
    title: 'Home',
    noHeader: true,
    icon: <HomeIcon />,
    routeRef: homeRouteRef,
    loader: () => import('./components/HomePage').then(m => <m.HomePage />),
  },
});

const requestsPage = PageBlueprint.make({
  name: 'requests',
  params: {
    path: '/requests',
    title: 'Requests',
    noHeader: true,
    icon: <AssignmentIcon />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/RequestsPage').then(m => <m.RequestsPage />),
  },
});

const requestCatalogPage = PageBlueprint.make({
  name: 'request-catalog',
  params: {
    path: '/request-catalog',
    title: 'New Request',
    noHeader: true,
    icon: <AddCircleOutlineIcon />,
    loader: () =>
      import('./components/RequestCatalogPage').then(m => (
        <m.RequestCatalogPage />
      )),
  },
});

const resourcesPage = PageBlueprint.make({
  name: 'resources',
  params: {
    path: '/resources',
    title: 'Resources',
    noHeader: true,
    icon: <StorageIcon />,
    routeRef: resourcesRouteRef,
    loader: () =>
      import('./components/ResourcesPage').then(m => <m.ResourcesPage />),
  },
});

const requestPage = PageBlueprint.make({
  name: 'request',
  params: {
    path: '/requests/:id',
    noHeader: true,
    routeRef: requestRouteRef,
    loader: () =>
      import('./components/RequestPage').then(m => <m.RequestPage />),
  },
});

const dashboardPage = PageBlueprint.make({
  name: 'dashboard',
  params: {
    path: '/dashboard',
    title: 'Dashboard',
    noHeader: true,
    icon: <DashboardIcon />,
    routeRef: dashboardRouteRef,
    loader: () =>
      import('./components/DashboardPage').then(m => <m.DashboardPage />),
  },
});

const quotaPage = PageBlueprint.make({
  name: 'quota',
  params: {
    path: '/quota',
    title: 'Quota',
    routeRef: quotaRouteRef,
    noHeader: true,
    icon: <DataUsageIcon />,
    loader: () =>
      import('./components/quota/QuotaPage').then(m => <m.QuotaPage />),
  },
});

const adminPage = PageBlueprint.make({
  name: 'admin',
  params: {
    path: '/admin',
    title: 'Admin settings',
    noHeader: true,
    icon: <VerifiedUserIcon />,
    routeRef: adminRouteRef,
    loader: () =>
      import('./components/admin/AdminPage').then(m => <m.AdminPage />),
  },
});

export default createFrontendPlugin({
  pluginId: 'platform-requests',
  extensions: [
    requestsApi,
    platformConfigApi,
    homePage,
    requestsPage,
    requestCatalogPage,
    resourcesPage,
    requestPage,
    dashboardPage,
    quotaPage,
    adminPage,
    // `ui:field: QuotaLimits`; attaches to the scaffolder's form-fields API.
    quotaLimitsFormField,
  ],
  routes: { root: rootRouteRef },
});
