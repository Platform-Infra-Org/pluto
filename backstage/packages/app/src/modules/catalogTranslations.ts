import { coreComponentsTranslationRef } from '@backstage/core-components';
import {
  createFrontendModule,
  createTranslationMessages,
  createTranslationResource,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { apiDocsTranslationRef } from '@backstage/plugin-api-docs';
import { catalogTranslationRef } from '@backstage/plugin-catalog/alpha';
import { catalogImportTranslationRef } from '@backstage/plugin-catalog-import';
import { catalogReactTranslationRef } from '@backstage/plugin-catalog-react/alpha';
import { orgTranslationRef } from '@backstage/plugin-org';
import { searchTranslationRef } from '@backstage/plugin-search';
import { techdocsTranslationRef } from '@backstage/plugin-techdocs/alpha';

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
                  'indexPage.supportButtonContent': 'כל ישויות קטלוג התוכנה',
                  'entityPage.notFoundMessage':
                    'לא נמצאה ישות מסוג {{kind}} עם {{link}} המבוקשים.',
                  'entityPage.notFoundLinkText': 'הסוג, מרחב השמות והשם',
                  'aboutCard.title': 'אודות',
                  'aboutCard.refreshButtonTitle': 'רענון ישות',
                  'aboutCard.editButtonTitle': 'עריכת מטא-דאטה',
                  'aboutCard.editButtonAriaLabel': 'עריכה',
                  'aboutCard.createSimilarButtonTitle': 'יצירת ישות דומה',
                  'aboutCard.refreshScheduledMessage': 'הרענון תוזמן',
                  'aboutCard.refreshButtonAriaLabel': 'רענון',
                  'aboutCard.launchTemplate': 'הפעלת תבנית',
                  'aboutCard.viewTechdocs': 'צפייה במסמכים',
                  'aboutCard.viewSource': 'צפייה במקור',
                  'aboutCard.unknown': 'לא ידוע',
                  'aboutCard.descriptionField.label': 'תיאור',
                  'aboutCard.descriptionField.value': 'ללא תיאור',
                  'aboutCard.ownerField.label': 'בעלים',
                  'aboutCard.ownerField.value': 'ללא בעלים',
                  'aboutCard.domainField.label': 'דומיין',
                  'aboutCard.domainField.value': 'ללא דומיין',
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
                  'entityKindPicker.title': 'סוג ישות',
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
                  skipToContent: 'דילוג לתוכן',
                  'copyTextButton.tooltipText': 'הטקסט הועתק ללוח',
                  'simpleStepper.reset': 'איפוס',
                  'simpleStepper.finish': 'סיום',
                  'simpleStepper.next': 'הבא',
                  'simpleStepper.skip': 'דילוג',
                  'simpleStepper.back': 'חזרה',
                  'errorPage.subtitle': 'שגיאה {{status}}: {{statusMessage}}',
                  'errorPage.title': 'אירעה שגיאה בלתי צפויה',
                  'errorPage.goBack': 'חזרה',
                  'errorPage.showMoreDetails': 'הצגת פרטים נוספים',
                  'errorPage.showLessDetails': 'הסתרת פרטים',
                  'oauthRequestDialog.title': 'נדרשת התחברות',
                  'oauthRequestDialog.authRedirectTitle':
                    'פעולה זו תעביר לעמוד ההתחברות.',
                  'oauthRequestDialog.login': 'התחברות',
                  'oauthRequestDialog.rejectAll': 'דחיית הכול',
                  'oauthRequestDialog.message':
                    'יש להתחבר כדי לאפשר ל־{{appTitle}} גישה אל {{provider}}.',
                  'supportButton.title': 'תמיכה',
                  'supportButton.close': 'סגירה',
                  'table.filter.title': 'מסננים',
                  'table.filter.clearAll': 'ניקוי הכול',
                  'table.filter.placeholder': 'כל התוצאות',
                  'table.toolbar.search': 'סינון',
                  'table.header.actions': 'פעולות',
                  'table.body.emptyDataSourceMessage': 'אין רשומות להצגה',
                  'table.pagination.firstTooltip': 'עמוד ראשון',
                  'table.pagination.lastTooltip': 'עמוד אחרון',
                  'table.pagination.nextTooltip': 'העמוד הבא',
                  'table.pagination.previousTooltip': 'העמוד הקודם',
                  'table.pagination.labelRowsSelect': 'שורות',
                  'autoLogout.stillTherePrompt.title': 'התנתקות עקב חוסר פעילות',
                  'autoLogout.stillTherePrompt.buttonText': 'המשך עבודה',
                  'logViewer.downloadBtn.tooltip': 'הורדת לוגים',
                  'logViewer.searchField.placeholder': 'חיפוש',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'techdocs-he',
      params: {
        resource: createTranslationResource({
          ref: techdocsTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: techdocsTranslationRef,
                messages: {
                  'aboutCard.viewTechdocs': 'צפייה במסמכים',
                  'notFound.title': 'התיעוד לא נמצא',
                  'buildLogs.title': 'פרטי בנייה',
                  'buildLogs.closeDrawer': 'סגירת חלונית',
                  'buildLogs.showBuildLogs': 'הצגת לוגי בנייה',
                  'buildLogs.waitingForLogs': 'ממתין ללוגים…',
                  'search.noResults': 'לא נמצאו תוצאות',
                  'search.placeholder': 'חיפוש במסמכי {{entityTitle}}',
                  'readerPageHeader.owner': 'בעלים',
                  'readerPageHeader.lifecycle': 'מחזור חיים',
                  'readerPageHeader.source': 'מקור',
                  'pageWrapper.title': 'מסמכים',
                  'pageWrapper.subtitle': 'מסמכים זמינים ב־{{orgName}}',
                  'table.columns.document': 'מסמך',
                  'table.columns.owner': 'בעלים',
                  'table.columns.kind': 'סוג ישות',
                  'table.columns.type': 'סוג',
                  'table.header.actions': 'פעולות',
                  'table.toolbar.searchPlaceholder': 'סינון',
                  'table.pagination.labelRowsSelect': 'שורות',
                  'table.body.emptyDataSourceMessage': 'אין רשומות להצגה',
                  'table.actions.copyDocsUrl': 'העתקת קישור למסמך',
                  'table.actions.addToFavorites': 'הוספה למועדפים',
                  'table.actions.removeFromFavorites': 'הסרה מהמועדפים',
                  'table.emptyState.title': 'אין מסמכים להצגה',
                  'table.title.all': 'הכול',
                  'error.couldNotLoad': 'טעינת המסמכים נכשלה.',
                  'nav.title': 'מסמכים',
                  'entityContent.title': 'מסמכים',
                  'reader.settings': 'הגדרות',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'search-he',
      params: {
        resource: createTranslationResource({
          ref: searchTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: searchTranslationRef,
                messages: {
                  'searchModal.viewFullResults': 'לכל התוצאות',
                  'searchType.allResults': 'כל התוצאות',
                  'searchType.tabs.allTitle': 'הכול',
                  'searchType.accordion.allTitle': 'הכול',
                  'searchType.accordion.collapse': 'כיווץ',
                  'searchType.accordion.numberOfResults': '{{number}} תוצאות',
                  'sidebarSearchModal.title': 'חיפוש',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'org-he',
      params: {
        resource: createTranslationResource({
          ref: orgTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: orgTranslationRef,
                messages: {
                  'ownershipCard.title': 'בעלות',
                  'ownershipCard.aggregateRelationsToggle.label':
                    'כולל בעלות עקיפה',
                  'userProfileCard.userNotFound': 'המשתמש לא נמצא',
                  'userProfileCard.editIconButtonTitle': 'עריכת מטא-דאטה',
                  'userProfileCard.listItemTitle.email': 'דוא״ל',
                  'userProfileCard.listItemTitle.memberOf': 'חברות בקבוצות',
                  'userProfileCard.moreGroupButtonTitle': 'עוד ({{number}})…',
                  'userProfileCard.allGroupDialog.title':
                    'כל הקבוצות של {{name}}:',
                  'userProfileCard.allGroupDialog.closeButtonTitle': 'סגירה',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'api-docs-he',
      params: {
        resource: createTranslationResource({
          ref: apiDocsTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: apiDocsTranslationRef,
                messages: {
                  'apiDefinitionCard.error.title': 'טעינת הגדרת ה־API נכשלה',
                  'apiDefinitionCard.rawButtonTitle': 'Raw',
                  'apiDefinitionDialog.closeButtonTitle': 'סגירה',
                  'apiDefinitionDialog.tabsAriaLabel': 'אפשרויות הגדרת API',
                  'apiDefinitionDialog.rawButtonTitle': 'Raw',
                  'defaultApiExplorerPage.title': 'ממשקי API',
                  'defaultApiExplorerPage.subtitle':
                    'עיון בממשקי API של {{orgName}}',
                  'defaultApiExplorerPage.pageTitleOverride': 'ממשקי API',
                  'defaultApiExplorerPage.createButtonTitle': 'רישום API קיים',
                  'defaultApiExplorerPage.supportButtonTitle': 'כל ממשקי ה־API',
                  'consumedApisCard.title': 'ממשקי API נצרכים',
                  'consumedApisCard.error.title': 'טעינת ממשקי ה־API נכשלה',
                  'hasApisCard.title': 'ממשקי API',
                  'hasApisCard.error.title': 'טעינת ממשקי ה־API נכשלה',
                  'providedApisCard.title': 'ממשקי API מסופקים',
                  'providedApisCard.error.title': 'טעינת ממשקי ה־API נכשלה',
                  'apiEntityColumns.typeTitle': 'סוג',
                  'apiEntityColumns.apiDefinitionTitle': 'הגדרת API',
                  'consumingComponentsCard.title': 'צרכנים',
                  'consumingComponentsCard.error.title': 'טעינת הרכיבים נכשלה',
                  'providingComponentsCard.title': 'ספקים',
                  'providingComponentsCard.error.title': 'טעינת הרכיבים נכשלה',
                },
              }),
            }),
          },
        }),
      },
    }),
    TranslationBlueprint.make({
      name: 'catalog-import-he',
      params: {
        resource: createTranslationResource({
          ref: catalogImportTranslationRef,
          translations: {
            he: async () => ({
              default: createTranslationMessages({
                ref: catalogImportTranslationRef,
                messages: {
                  'buttons.back': 'חזרה',
                  'defaultImportPage.headerTitle': 'רישום רכיב קיים',
                  'defaultImportPage.contentHeaderTitle':
                    'הוספת רכיב למעקב ב־{{appTitle}}',
                  'importInfoCard.title': 'רישום רכיב קיים',
                  'importInfoCard.fileLinkTitle': 'קישור לקובץ ישות קיים',
                  'importInfoCard.examplePrefix': 'דוגמה: ',
                  'importStepper.singleLocation.title': 'בחירת מיקומים',
                  'importStepper.multipleLocations.title': 'בחירת מיקומים',
                  'importStepper.noLocation.title': 'יצירת Pull Request',
                },
              }),
            }),
          },
        }),
      },
    }),
  ],
});
