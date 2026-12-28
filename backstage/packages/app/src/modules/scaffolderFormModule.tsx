import { ReactNode } from 'react';
import { Route, Routes, useParams } from 'react-router-dom';
import {
  BreadcrumbEntry,
  coreExtensionData,
  createFrontendModule,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import {
  PlutoTemplateWizard,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';

function PlutoTemplateWizardRoute() {
  const { namespace = 'default', templateName = '' } = useParams();
  const { t } = usePlutoLanguage();
  const rootLink = useRouteRef(scaffolderPlugin.routes.root);
  const taskLink = useRouteRef(scaffolderPlugin.routes.ongoingTask);

  return (
    <BreadcrumbEntry
      entry={{ label: templateName || t('Template'), href: '.' }}
    >
      <PlutoTemplateWizard
        namespace={namespace}
        templateName={templateName}
        fallbackPath={rootLink?.() ?? '/create'}
        taskPath={taskId => taskLink?.({ taskId }) ?? `/create/tasks/${taskId}`}
      />
    </BreadcrumbEntry>
  );
}

function PlutoTemplatesRouter({ fallback }: { fallback: ReactNode }) {
  return (
    <Routes>
      <Route
        path=":namespace/:templateName"
        element={<PlutoTemplateWizardRoute />}
      />
      <Route path="*" element={fallback} />
    </Routes>
  );
}

// Override only the selected-template wizard route so Scaffolder forms render
// Pluto's collapsible RJSF templates and structured Review view, while the
// template catalog list (and its app-config `groups`) remain untouched.
const plutoTemplatesSubPage = scaffolderPlugin
  .getExtension('sub-page:scaffolder/templates')
  .override({
    *factory(originalFactory) {
      const original = originalFactory();
      const originalElement = original.get(coreExtensionData.reactElement);
      for (const output of original) {
        if (output.id !== coreExtensionData.reactElement.id) {
          yield output;
        }
      }
      yield coreExtensionData.reactElement(
        <PlutoTemplatesRouter fallback={originalElement} />,
      );
    },
  });

export const scaffolderFormModule = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [plutoTemplatesSubPage],
});
