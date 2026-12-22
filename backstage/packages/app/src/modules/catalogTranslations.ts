import { coreComponentsTranslationRef } from '@backstage/core-components';
import {
  createFrontendModule,
  createTranslationMessages,
  createTranslationResource,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { catalogTranslationRef } from '@backstage/plugin-catalog/alpha';
import { catalogReactTranslationRef } from '@backstage/plugin-catalog-react/alpha';

export const catalogTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'catalog-he',
      params: {
        resource: createTranslationResource({
          ref: catalogTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: catalogTranslationRef,
                messages: {
                  'indexPage.title': 'קטלוג הפלטפורמה',
                  'indexPage.createButtonTitle': 'יצירה',
                  'catalogTable.viewActionTitle': 'פתיחה',
                  'catalogTable.editActionTitle': 'עריכה',
                  'catalogTable.starActionTitle': 'הוספה למועדפים',
                  'catalogTable.unStarActionTitle': 'הסרה מהמועדפים',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'catalog-react-he',
      params: {
        resource: createTranslationResource({
          ref: catalogReactTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: catalogReactTranslationRef,
                messages: {
                  'catalogFilter.title': 'מסננים',
                  'catalogFilter.buttonTitle': 'סינון',
                  'entityKindPicker.title': 'קטגוריה',
                  'entityTypePicker.title': 'סוג',
                  'entityTypePicker.optionAllTitle': 'הכול',
                  'entityLifecyclePicker.title': 'מחזור חיים',
                  'entityNamespacePicker.title': 'מרחב שמות',
                  'entityOwnerPicker.title': 'בעלים',
                  'entityProcessingStatusPicker.title': 'מצב עיבוד',
                  'entityTagPicker.title': 'תגיות',
                  'entitySearchBar.placeholder': 'חיפוש',
                  'userListPicker.orgFilterAllLabel': 'הכול',
                  'userListPicker.personalFilter.title': 'אישי',
                  'userListPicker.personalFilter.ownedLabel': 'בבעלותי',
                  'userListPicker.personalFilter.starredLabel': 'מועדפים',
                  'entityTableColumnTitle.name': 'שם',
                  'entityTableColumnTitle.system': 'מערכת',
                  'entityTableColumnTitle.owner': 'בעלים',
                  'entityTableColumnTitle.type': 'סוג',
                  'entityTableColumnTitle.lifecycle': 'מחזור חיים',
                  'entityTableColumnTitle.description': 'תיאור',
                  'entityTableColumnTitle.tags': 'תגיות',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'backstage-table-he',
      params: {
        resource: createTranslationResource({
          ref: coreComponentsTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: coreComponentsTranslationRef,
                messages: {
                  'table.header.actions': 'פעולות',
                  'table.body.emptyDataSourceMessage': 'אין רשומות להצגה',
                  'table.pagination.firstTooltip': 'עמוד ראשון',
                  'table.pagination.lastTooltip': 'עמוד אחרון',
                  'table.pagination.nextTooltip': 'העמוד הבא',
                  'table.pagination.previousTooltip': 'העמוד הקודם',
                },
              }),
            }),
          },
        }),
      },
    }),
  ],
});
