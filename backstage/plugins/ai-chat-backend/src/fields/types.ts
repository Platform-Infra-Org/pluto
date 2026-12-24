export type DraftValue =
  | string
  | number
  | boolean
  | DraftValue[]
  | { [k: string]: DraftValue };
export type DraftValues = Record<string, DraftValue>; // keyed by dotted path
export type FieldKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'choice'
  | 'multi-choice'
  | 'entity'
  | 'entities'
  | 'tags'
  | 'name'
  | 'repo'
  | 'object'
  | 'secret'
  | 'file'
  | 'unknown';
export type FieldSpec = {
  path: string;
  page: number;
  pageTitle: string;
  title: string;
  description?: string;
  declarations: Record<string, unknown>[]; // every page that declares this path
  /** Every declaration, live branch or not: what decides if it is a secret. */
  everyDeclaration?: Record<string, unknown>[];
  uiField?: string;
  uiWidget?: string;
  uiOptions: Record<string, unknown>;
  required: boolean;
  dependsOn: string[]; // absolute dotted paths
  active: boolean; // false when its conditional branch is off
};
export type TemplateForm = {
  templateRef: string;
  title: string;
  pages: { index: number; title: string }[];
  fields: FieldSpec[];
};
export type FieldState =
  | 'filled'
  | 'missing'
  | 'invalid'
  | 'optional'
  | 'needs-form'
  | 'waiting';
export type Choice = { value: DraftValue; label: string };
export type Language = 'en' | 'he';
