/**
 * The typed name and repository pickers: no live choices, only the rules the
 * template and Backstage put on the value.
 */
import { KubernetesValidatorFunctions } from '@backstage/catalog-model';
import type { FieldContext, FieldHandler } from './handlers';
import { reason } from './reasons';
import { standardHandler } from './standard';
import type { FieldSpec } from './types';

const PICKERS = new Set([
  'EntityNamePicker',
  'RepoUrlPicker',
  'RepoOwnerPicker',
  'RepoBranchPicker',
]);

/** Refused when the template declares a list and `value` is not on it. */
function notAllowed(
  spec: FieldSpec,
  option: string,
  key: string,
  value: string | null,
  ctx: FieldContext,
) {
  const list = spec.uiOptions[option];
  if (value === null || !Array.isArray(list) || !list.length) return undefined;
  return list.includes(value)
    ? undefined
    : reason(ctx.language, key, list.join(', '));
}

/** RepoUrlPicker's saved form: `host?owner=…&repo=…`. */
function repoUrl(spec: FieldSpec, value: string, ctx: FieldContext) {
  let url: URL | undefined;
  try {
    url = new URL(`https://${value}`);
  } catch {
    url = undefined;
  }
  // ponytail: which of owner/project/workspace a host needs depends on its
  // integration type, which the scaffolder checks on submit.
  const q = url?.searchParams;
  if (
    !url ||
    !value.startsWith(`${url.host}?`) ||
    !q!.get('repo') ||
    !(q!.get('owner') || q!.get('project'))
  )
    return reason(ctx.language, 'repoUrl');
  return (
    notAllowed(spec, 'allowedHosts', 'hostAllowed', url.host, ctx) ??
    notAllowed(
      spec,
      'allowedOwners',
      'ownerAllowed',
      // With owners listed, a project alone does not name one.
      q!.get('workspace') ?? q!.get('owner') ?? '',
      ctx,
    ) ??
    notAllowed(
      spec,
      'allowedOrganizations',
      'organizationAllowed',
      q!.get('organization'),
      ctx,
    ) ??
    notAllowed(
      spec,
      'allowedProjects',
      'projectAllowed',
      q!.get('project'),
      ctx,
    ) ??
    notAllowed(spec, 'allowedRepos', 'repoAllowed', q!.get('repo'), ctx)
  );
}

export const textPickersHandler: FieldHandler = {
  id: 'text-pickers',
  matches: spec => PICKERS.has(spec.uiField ?? ''),
  kind: spec => (spec.uiField === 'EntityNamePicker' ? 'name' : 'repo'),

  async validate(spec, value, ctx) {
    const broken = await standardHandler.validate(spec, value, ctx);
    if (broken) return broken;
    if (typeof value !== 'string' || !value)
      return reason(ctx.language, 'invalid');
    if (spec.uiField === 'EntityNamePicker')
      return KubernetesValidatorFunctions.isValidObjectName(value)
        ? undefined
        : reason(ctx.language, 'entityName');
    if (spec.uiField === 'RepoUrlPicker') return repoUrl(spec, value, ctx);
    if (spec.uiField !== 'RepoOwnerPicker') return undefined;
    const excluded = spec.uiOptions.excludedOwners;
    if (Array.isArray(excluded) && excluded.includes(value))
      return reason(ctx.language, 'invalid');
    return notAllowed(spec, 'allowedOwners', 'ownerAllowed', value, ctx);
  },
};
