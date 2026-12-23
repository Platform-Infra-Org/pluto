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
/** The parts of the server's draft the mini form reads. */
export type RequestDraft = {
  templateRef: string;
  values: Record<string, unknown>;
  fields: {
    path: string;
    title: string;
    state: FieldState;
    reason?: string;
    waitingFor?: string[];
  }[];
};
