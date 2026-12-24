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
    'templateWizardPage.title': 'New request',
    'templateWizardPage.pageTitle': 'New request',
  },
});

const hebrewScaffolder = createTranslationResource({
  ref: scaffolderTranslationRef,
  translations: {
    he: async () => ({
      default: createTranslationMessages({
        ref: scaffolderTranslationRef,
        messages: {
          'aboutCard.launchTemplate': 'הפעלת תבנית',
          'templateListPage.title': 'בקשה חדשה',
          'templateListPage.subtitle': 'יצירת בקשות חדשות מתוך תבניות הפלטפורמה',
          'templateListPage.pageTitle': 'בקשה חדשה',
          'templateListPage.templateGroups.defaultTitle': 'תבניות',
          'templateListPage.templateGroups.otherTitle': 'תבניות נוספות',
          'templateListPage.contentHeader.registerExistingButtonTitle':
            'רישום רכיב קיים',
          'templateListPage.additionalLinksForEntity.viewTechDocsTitle':
            'צפייה במסמכים',
          'templateWizardPage.title': 'בקשה חדשה',
          'templateWizardPage.subtitle':
            'מילוי פרטי הבקשה ושליחה לאישור ולביצוע',
          'templateWizardPage.pageTitle': 'בקשה חדשה',
          'templateWizardPage.templateWithTitle': 'בקשה חדשה — {{templateTitle}}',
          'templateWizardPage.pageContextMenu.editConfigurationTitle':
            'עריכת תצורה',
          'ongoingTask.title': 'הרצת',
          'ongoingTask.pageTitle.hasTemplateName': 'הרצת {{templateName}}',
          'ongoingTask.pageTitle.noTemplateName': 'הרצת תבנית',
          'ongoingTask.subtitle': 'משימה {{taskId}}',
          'ongoingTask.cancelButtonTitle': 'ביטול',
          'ongoingTask.retryButtonTitle': 'ניסיון חוזר',
          'ongoingTask.startOverButtonTitle': 'התחלה מחדש',
          'ongoingTask.hideLogsButtonTitle': 'הסתרת Pod Logs',
          'ongoingTask.showLogsButtonTitle': 'הצגת Pod Logs',
          'ongoingTask.contextMenu.moreOptions': 'אפשרויות נוספות',
          'ongoingTask.contextMenu.hideLogs': 'הסתרת Pod Logs',
          'ongoingTask.contextMenu.showLogs': 'הצגת Pod Logs',
          'ongoingTask.contextMenu.hideButtonBar': 'הסתרת סרגל הכפתורים',
          'ongoingTask.contextMenu.showButtonBar': 'הצגת סרגל הכפתורים',
          'ongoingTask.contextMenu.retry': 'ניסיון חוזר',
          'ongoingTask.contextMenu.startOver': 'התחלה מחדש',
          'ongoingTask.contextMenu.cancel': 'ביטול',
          'actionsPage.title': 'פעולות מותקנות',
          'actionsPage.pageTitle': 'פעולות מותקנות',
          'actionsPage.subtitle': 'רשימת כל הפעולות הזמינות לתבניות',
          'actionsPage.content.emptyState.title': 'אין מידע להצגה',
          'actionsPage.content.searchFieldPlaceholder': 'חיפוש פעולה',
          'actionsPage.action.input': 'קלט',
          'actionsPage.action.output': 'פלט',
          'actionsPage.action.examples': 'דוגמאות',
          'fields.entityNamePicker.title': 'שם',
          'fields.entityNamePicker.description': 'שם ייחודי למשאב',
          'fields.entityPicker.title': 'ישות',
          'fields.entityPicker.description': 'ישות מהקטלוג',
          'fields.entityTagsPicker.title': 'תגיות',
          'fields.multiEntityPicker.title': 'ישויות',
          'fields.multiEntityPicker.description': 'ישויות מהקטלוג',
          'fields.myGroupsPicker.title': 'קבוצה',
          'fields.myGroupsPicker.description': 'קבוצה מהקטלוג',
          'fields.ownedEntityPicker.title': 'ישות',
          'fields.ownedEntityPicker.description': 'ישות מהקטלוג',
          'fields.ownerPicker.title': 'בעלים',
          'fields.ownerPicker.description': 'הצוות או המשתמש האחראי',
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
