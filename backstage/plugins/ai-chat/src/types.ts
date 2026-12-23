/** Copies of the backend's shapes: the frontend doesn't import backend code. */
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
export type FieldState =
  | 'filled'
  | 'missing'
  | 'invalid'
  | 'optional'
  | 'needs-form'
  | 'waiting';
export type Choice = { value: unknown; label: string };
export type ChoiceResult =
  | { status: 'ok'; choices: Choice[]; truncated: boolean }
  | { status: 'waiting'; waitingFor: string[] }
  | { status: 'unavailable'; reason: string };
export type AskField = {
  path: string;
  page: number;
  title: string;
  kind: FieldKind;
  required: boolean;
  dependsOn: string[];
  state: FieldState;
  reason?: string;
  /** Absent in a reloaded conversation: fetched again. */
  choices?: Choice[];
  hasChoices?: boolean;
  truncated?: boolean;
  waitingFor?: string[];
};
export type FieldAsk = { templateRef: string; fields: AskField[] };
export type DraftFieldView = {
  path: string;
  page: number;
  title: string;
  kind: FieldKind;
  state: FieldState;
  value?: unknown;
  reason?: string;
  /** Absent only in a submitted draft saved before this shape. */
  dependsOn?: string[];
  waitingFor?: string[];
};
export type RequestDraft = {
  templateRef: string;
  title: string;
  values: Record<string, unknown>;
  pages: { index: number; title: string; filled: number; total: number }[];
  fields: DraftFieldView[];
  readyForReview: boolean;
  needsBrowserSubmit: boolean;
  firstIncompletePage: number | null;
  notes: string[];
  checkedAt: string;
};
export type DraftReview = { fingerprint: string; confirmedAt: string };
export type SubmissionReceipt = {
  taskId: string;
  templateRef: string;
  submittedAt: string;
  /** Submitted from the form, but the assistant's server never recorded it. */
  unrecorded?: boolean;
};
