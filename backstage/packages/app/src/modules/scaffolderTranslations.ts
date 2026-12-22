import {
  createFrontendModule,
  createTranslationMessages,
  createTranslationResource,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { scaffolderTranslationRef } from '@backstage/plugin-scaffolder';
import { scaffolderStepperTranslations } from '@internal/plugin-platform-ui';

const scaffolderMessages = createTranslationMessages({
  ref: scaffolderTranslationRef,
  messages: {
    'templateListPage.title': 'New request',
    'templateListPage.pageTitle': 'New request',
    'templateListPage.templateGroups.otherTitle': 'Other templates',
  },
});

const hebrewScaffolder = createTranslationResource({
  ref: scaffolderTranslationRef,
  translations: {
    he: async () => ({
      default: createTranslationMessages({
        ref: scaffolderTranslationRef,
        messages: {
          'templateListPage.title': 'בקשה חדשה',
          'templateListPage.pageTitle': 'בקשה חדשה',
          'templateListPage.templateGroups.otherTitle': 'תבניות נוספות',
          'ongoingTask.cancelButtonTitle': 'ביטול',
          'ongoingTask.retryButtonTitle': 'ניסיון חוזר',
          'ongoingTask.startOverButtonTitle': 'התחלה מחדש',
          'ongoingTask.hideLogsButtonTitle': 'הסתרת לוגים',
          'ongoingTask.showLogsButtonTitle': 'הצגת לוגים',
        },
      }),
    }),
  },
});

export const scaffolderTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      params: { resource: scaffolderMessages },
    }),
    TranslationBlueprint.make({
      name: 'scaffolder-he',
      params: { resource: hebrewScaffolder },
    }),
    TranslationBlueprint.make({
      name: 'scaffolder-stepper-he',
      params: { resource: scaffolderStepperTranslations },
    }),
  ],
});
