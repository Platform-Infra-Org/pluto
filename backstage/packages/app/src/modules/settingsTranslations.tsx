import { ReactNode, useMemo } from 'react';
import { ApiProvider } from '@backstage/core-app-api';
import {
  ApiRef,
  AppThemeApi,
  BreadcrumbEntry,
  PageBlueprint,
  PageLayoutTab,
  appThemeApiRef,
  coreExtensionData,
  createFrontendModule,
  createTranslationMessages,
  createTranslationResource,
  pluginHeaderActionsApiRef,
  useApi,
  useApiHolder,
  useRouteRef,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import userSettingsPlugin, {
  userSettingsTranslationRef,
} from '@backstage/plugin-user-settings/alpha';
import { PluginHeader } from '@backstage/ui';
import { usePlutoLanguage } from '@internal/plugin-platform-ui';
import SettingsIcon from '@material-ui/icons/Settings';
import { Navigate, Route, Routes, useResolvedPath } from 'react-router-dom';

const hebrewSettings = createTranslationResource({
  ref: userSettingsTranslationRef,
  translations: {
    he: async () => ({
      default: createTranslationMessages({
        ref: userSettingsTranslationRef,
        messages: {
          'settingsLayout.title': 'הגדרות',
          'defaultSettingsPage.tabsTitle.general': 'כללי',
          'defaultSettingsPage.tabsTitle.authProviders': 'ספקי אימות',
          'defaultSettingsPage.tabsTitle.featureFlags': 'דגלי תכונות',
          'profileCard.title': 'פרופיל',
          'appearanceCard.title': 'תצוגה',
          'themeToggle.title': 'מצב תצוגה',
          'themeToggle.description': 'בחירה בין מצב בהיר, כהה או לפי המערכת',
          'themeToggle.select': 'בחירת מצב {{theme}}',
          'themeToggle.names.auto': 'לפי המערכת',
          'themeToggle.names.light': 'בהיר',
          'themeToggle.names.dark': 'כהה',
          'themeToggle.selectAuto': 'בחירת מצב התצוגה לפי המערכת',
          'languageToggle.title': 'שפה',
          'languageToggle.description': 'בחירת שפת הממשק',
          'languageToggle.select': 'בחירת שפה: {{language}}',
          'pinToggle.title': 'הצמדת סרגל הצד',
          'pinToggle.description': 'השארת סרגל הצד פתוח',
          'pinToggle.ariaLabelTitle': 'הצמדת סרגל הצד',
          'pinToggle.switchTitles.pin': 'הצמדת סרגל הצד',
          'pinToggle.switchTitles.unpin': 'ביטול הצמדת סרגל הצד',
          'identityCard.title': 'זהות ב־Backstage',
          'identityCard.noIdentityTitle': 'אין זהות ב־Backstage',
          'identityCard.userEntity': 'ישות משתמש',
          'identityCard.ownershipEntities': 'ישויות בבעלות',
          'signOutMenu.title': 'התנתקות',
          'signOutMenu.moreIconTitle': 'אפשרויות נוספות',
        },
      }),
    }),
  },
});

const settingsRoute = userSettingsPlugin.routes.root;
const settingsIcon = <SettingsIcon fontSize="inherit" />;

function LocalizedSettingsLayout({
  title,
  tabs,
}: {
  title: string;
  tabs: Array<PageLayoutTab & { content: ReactNode }>;
}) {
  const { t } = useTranslationRef(userSettingsTranslationRef);
  const apis = useApiHolder();
  const themeApi = useApi(appThemeApiRef);
  const headerActions = useApi(pluginHeaderActionsApiRef);
  const settingsPath = useRouteRef(settingsRoute);
  const parentPath = useResolvedPath('.').pathname.replace(/\/$/, '');
  const { isHebrew } = usePlutoLanguage();
  const light = t('themeToggle.names.light');
  const dark = t('themeToggle.names.dark');
  const settingsApis = useMemo(() => {
    if (!isHebrew) return apis;
    const themeTitles: Record<string, string> = {
      'platform-light': light,
      'platform-dark': dark,
    };
    // The built-in selector reads custom theme labels from the installed themes.
    const localizedThemes: AppThemeApi = {
      getInstalledThemes: () =>
        themeApi.getInstalledThemes().map(theme => ({
          ...theme,
          title: themeTitles[theme.id] ?? theme.title,
        })),
      getActiveThemeId: () => themeApi.getActiveThemeId(),
      activeThemeId$: () => themeApi.activeThemeId$(),
      setActiveThemeId: id => themeApi.setActiveThemeId(id),
    };
    return {
      get<T>(ref: ApiRef<T>): T | undefined {
        return ref.id === appThemeApiRef.id
          ? (localizedThemes as T)
          : apis.get(ref);
      },
    };
  }, [apis, dark, isHebrew, light, themeApi]);

  const tabLabels: Record<string, string> = {
    general: t('defaultSettingsPage.tabsTitle.general'),
    'auth-providers': t('defaultSettingsPage.tabsTitle.authProviders'),
    'feature-flags': t('defaultSettingsPage.tabsTitle.featureFlags'),
  };
  const localizedTabs = tabs.map(tab => ({
    ...tab,
    label: isHebrew ? (tabLabels[tab.id] ?? (tab.id === 'ai-chat' ? 'עוזר AI' : tab.label)) : tab.label,
  }));
  const firstTab = tabs[0];

  return (
    <div className="sc-user-settings">
      <PluginHeader
        title={isHebrew ? t('settingsLayout.title') : title}
        titleLink={settingsPath?.()}
        customActions={headerActions.getPluginHeaderActions('user-settings')}
        tabs={localizedTabs.map(tab => ({
          id: tab.id,
          label: tab.label,
          href: tab.href.startsWith('/') ? tab.href : `${parentPath}/${tab.href}`,
          matchStrategy: 'prefix',
        }))}
      />
      <ApiProvider apis={settingsApis}>
        <Routes>
          {firstTab && (
            <Route index element={<Navigate to={firstTab.href} replace />} />
          )}
          {localizedTabs.map(tab => (
            <Route
              key={tab.id}
              path={`${tab.href}/*`}
              element={
                <BreadcrumbEntry entry={{ label: tab.label, href: tab.href }}>
                  {tab.content}
                </BreadcrumbEntry>
              }
            />
          ))}
        </Routes>
      </ApiProvider>
    </div>
  );
}

// Backstage 1.53 accepts static page titles. Keep its sub-page routing and
// translate the header at render time so switching languages updates it.
const settingsPage = PageBlueprint.makeWithOverrides({
  *factory(originalFactory, { config, inputs }) {
    const title = config.title ?? 'Settings';
    const page = originalFactory({
      path: '/settings',
      routeRef: settingsRoute,
      title,
      icon: settingsIcon,
    });
    const tabs = inputs.pages.map(input => {
      const path = input.get(coreExtensionData.routePath);
      return {
        id: path,
        href: path,
        label: input.get(coreExtensionData.title) ?? path,
        content: input.get(coreExtensionData.reactElement),
      };
    });
    for (const output of page) {
      if (output.id !== coreExtensionData.reactElement.id) yield output;
    }
    yield coreExtensionData.reactElement(
      <LocalizedSettingsLayout title={title} tabs={tabs} />,
    );
  },
});

export const settingsTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'user-settings-he',
      params: { resource: hebrewSettings },
    }),
  ],
});

export const settingsPageModule = createFrontendModule({
  pluginId: 'user-settings',
  extensions: [settingsPage],
});
