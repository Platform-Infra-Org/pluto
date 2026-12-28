import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { Content, InfoCard, Progress } from '@backstage/core-components';
import {
  AnalyticsContext,
  errorApiRef,
  useApi,
  useApiHolder,
} from '@backstage/core-plugin-api';
import {
  CustomFieldValidator,
  FieldExtensionComponentProps,
  FieldExtensionOptions,
  FormProps,
  SecretsContextProvider,
  scaffolderApiRef,
  useCustomFieldExtensions,
  useCustomLayouts,
  useTemplateSecrets,
} from '@backstage/plugin-scaffolder-react';
import {
  ScaffolderField,
  SecretWidget,
  Stepper,
  Workflow,
  formFieldsApiRef,
  useFilteredSchemaProperties,
  useTemplateParameterSchema,
} from '@backstage/plugin-scaffolder-react/alpha';
import { JsonObject, JsonValue } from '@backstage/types';
import { usePlutoFormLanguage } from './formLanguage';
import { plutoRjsfTemplates } from './PlutoRjsfTemplates';
import { PlutoReviewState } from './PlutoReviewState';
import { isVmNetworkDemo, presentVmDemo } from './vmDemoPresentation';

function BuiltInSecretField(props: FieldExtensionComponentProps<string>) {
  const {
    schema: { description },
    rawErrors,
    disabled,
    errors,
    required,
    uiSchema,
  } = props;
  return (
    <ScaffolderField
      rawErrors={rawErrors}
      rawDescription={
        (uiSchema?.['ui:description'] as string | undefined) ?? description
      }
      disabled={disabled}
      errors={errors}
      required={required}
    >
      <SecretWidget
        name={props.name}
        onChange={value => props.onChange(value)}
        schema={props.schema}
        required={required}
        disabled={disabled}
      />
    </ScaffolderField>
  );
}

const BUILTIN_SECRET_EXTENSION: FieldExtensionOptions<any, any> = {
  name: 'Secret',
  component: BuiltInSecretField,
};

const validateMultiEntityPicker: CustomFieldValidator<string[]> = (
  values,
  validation,
) => {
  if (!Array.isArray(values)) return;
  for (const value of values) {
    try {
      parseEntityRef(value);
    } catch {
      validation.addError(`${value} is not a valid entity ref`);
    }
  }
};

export interface FormDecoratorRunner {
  run: (opts: {
    formState: Record<string, JsonValue>;
    secrets: Record<string, string>;
    manifest?: {
      formDecorators?: Array<{ id: string; input?: JsonObject }>;
      EXPERIMENTAL_formDecorators?: Array<{ id: string; input?: JsonObject }>;
    };
  }) => Promise<{
    formState: Record<string, JsonValue>;
    secrets: Record<string, string>;
  }>;
}

function PlutoTemplateWizardInner({
  namespace,
  templateName,
  fallbackPath,
  taskPath,
  decoratorRunner,
}: {
  namespace: string;
  templateName: string;
  fallbackPath: string;
  taskPath: (taskId: string) => string;
  decoratorRunner?: FormDecoratorRunner;
}) {
  const scaffolderApi = useApi(scaffolderApiRef);
  const formFieldsApi = useApi(formFieldsApiRef);
  const errorApi = useApi(errorApiRef);
  const apiHolder = useApiHolder();
  const { secrets: contextSecrets } = useTemplateSecrets();
  const navigate = useNavigate();
  const [isCreating, setIsCreating] = useState(false);
  const [loadedFields, setLoadedFields] = useState<
    FieldExtensionOptions<any, any>[] | undefined
  >(undefined);

  const customFieldExtensions = useCustomFieldExtensions(undefined);
  const customLayouts = useCustomLayouts(undefined);

  const templateRef = stringifyEntityRef({
    kind: 'Template',
    namespace,
    name: templateName,
  });
  const { manifest, loading } = useTemplateParameterSchema(templateRef);
  const vmDemo = isVmNetworkDemo(namespace, templateName);
  const vmDemoManifest = useFilteredSchemaProperties(vmDemo ? manifest : undefined);
  const { t } = usePlutoFormLanguage();
  const localizedVmDemo = useMemo(
    () => vmDemoManifest && presentVmDemo(vmDemoManifest, t),
    [vmDemoManifest, t],
  );

  useEffect(() => {
    let active = true;
    formFieldsApi
      .loadFormFields()
      .then(fields => {
        if (active) {
          setLoadedFields(
            fields as unknown as FieldExtensionOptions<any, any>[],
          );
        }
      })
      .catch(err => {
        errorApi.post(
          err instanceof Error
            ? err
            : new Error(`Failed to load Scaffolder form fields: ${String(err)}`),
        );
        if (active) setLoadedFields([]);
      });
    return () => {
      active = false;
    };
  }, [errorApi, formFieldsApi]);

  const extensions = useMemo(() => {
    const combined: FieldExtensionOptions<any, any>[] = [
      ...customFieldExtensions,
      ...(loadedFields ?? []).map(ext =>
        ext.name === 'MultiEntityPicker' && !ext.validation
          ? { ...ext, validation: validateMultiEntityPicker }
          : ext,
      ),
    ];
    if (!combined.some(ext => ext.name === BUILTIN_SECRET_EXTENSION.name)) {
      combined.push(BUILTIN_SECRET_EXTENSION);
    }
    return combined;
  }, [customFieldExtensions, loadedFields]);

  const onCreate = useCallback(
    async (initialValues: Record<string, JsonValue>) => {
      if (isCreating) return;
      setIsCreating(true);
      try {
        let values = initialValues;
        let secrets = contextSecrets;
        if (decoratorRunner) {
          const decorated = await decoratorRunner.run({
            formState: initialValues,
            secrets: contextSecrets,
            manifest: manifest as Parameters<FormDecoratorRunner['run']>[0]['manifest'],
          });
          values = decorated.formState;
          secrets = decorated.secrets;
        }
        const { taskId } = await scaffolderApi.scaffold({
          templateRef,
          values,
          secrets,
        });
        navigate(taskPath(taskId));
      } finally {
        setIsCreating(false);
      }
    },
    [
      apiHolder,
      contextSecrets,
      decoratorRunner,
      isCreating,
      manifest,
      navigate,
      scaffolderApi,
      taskPath,
      templateRef,
    ],
  );

  const onError = useCallback(
    () => <Navigate to={fallbackPath} replace />,
    [fallbackPath],
  );

  const formProps = useMemo(
    () =>
      ({
        // Disable browser HTML5 constraint validation so RJSF's AJV8 validator
        // always runs on submit — even when a collapsed array item holds a
        // required/constrained field — allowing PlutoArrayFieldTemplate to
        // auto-expand errored items and display PlutoErrorListTemplate.
        noHtml5Validate: true,
        templates: plutoRjsfTemplates,
      }) as FormProps,
    [],
  );

  const components = useMemo(
    () => ({
      ReviewStateComponent: PlutoReviewState,
    }),
    [],
  );

  if (loadedFields === undefined || (vmDemo && loading)) {
    return <Progress />;
  }

  if (localizedVmDemo) {
    return (
      <AnalyticsContext attributes={{ entityRef: templateRef }}>
        <Content>
          {isCreating && <Progress />}
          <InfoCard
            title={localizedVmDemo.title}
            subheader={localizedVmDemo.description}
            titleTypographyProps={{ component: 'h2' }}
            noPadding
          >
            <Stepper
              manifest={localizedVmDemo}
              onCreate={onCreate}
              extensions={extensions}
              layouts={customLayouts}
              formProps={formProps}
              components={components}
            />
          </InfoCard>
        </Content>
      </AnalyticsContext>
    );
  }

  return (
    <AnalyticsContext attributes={{ entityRef: templateRef }}>
      {isCreating && <Progress />}
      <Workflow
        namespace={namespace}
        templateName={templateName}
        onCreate={onCreate}
        onError={onError}
        extensions={extensions}
        layouts={customLayouts}
        formProps={formProps}
        components={components}
      />
    </AnalyticsContext>
  );
}

export function PlutoTemplateWizard(props: {
  namespace: string;
  templateName: string;
  fallbackPath: string;
  taskPath: (taskId: string) => string;
  decoratorRunner?: FormDecoratorRunner;
}) {
  return (
    <SecretsContextProvider>
      <PlutoTemplateWizardInner {...props} />
    </SecretsContextProvider>
  );
}
