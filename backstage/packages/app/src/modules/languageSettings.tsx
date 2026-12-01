import {
  createFrontendModule,
  SubPageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Page,
  PageHeader,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';

function LanguageSettingsPage() {
  const { language, isHebrew, setLanguage, t } = usePlutoLanguage();
  return (
    <Page>
      <PageHeader title={t('Language')} />
      <Card>
        <CardHeader
          title={t('Language')}
          description={t(
            'Choose the language used for Pluto’s interface. Names and resource titles stay as they are in the catalog.',
          )}
        />
        <CardBody>
          <div
            className="sc-language-options"
            role="group"
            aria-label={t('Language')}
          >
            <Button
              variant={language === 'he' ? 'primary' : 'outline'}
              aria-pressed={language === 'he'}
              onClick={() => setLanguage('he')}
            >
              {t('Hebrew')}
            </Button>
            <Button
              variant={language === 'en' ? 'primary' : 'outline'}
              aria-pressed={language === 'en'}
              onClick={() => setLanguage('en')}
            >
              English
            </Button>
          </div>
          <p className="sc-muted sc-language-note">
            {t('Language preference saved in this browser.')}
          </p>
        </CardBody>
      </Card>
    </Page>
  );
}

export const languageSettingsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    SubPageBlueprint.make({
      name: 'language',
      attachTo: { id: 'page:user-settings', input: 'pages' },
      params: {
        path: 'language',
        title: 'Language',
        loader: async () => <LanguageSettingsPage />,
      },
    }),
  ],
});
