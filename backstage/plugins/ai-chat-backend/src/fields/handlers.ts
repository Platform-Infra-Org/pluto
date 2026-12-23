/** One handler per kind of form control; `handlerFor` picks a field's. */
import type { BackstageClient } from '../tools/backstageClient';
import { dynamicSelectHandler } from './dynamicSelect';
import type { OptionCache } from './optionCache';
import { hiddenHandler, standardHandler, unknownHandler } from './standard';
import type {
  Choice,
  DraftValue,
  DraftValues,
  FieldKind,
  FieldSpec,
  Language,
} from './types';

export type FieldContext = {
  userEntityRef: string;
  ownershipRefs: string[];
  values: DraftValues;
  language: Language;
  client: BackstageClient; // user-scoped (tools/backstageClient.ts)
  options: OptionCache;
};
export type ChoiceResult =
  | { status: 'ok'; choices: Choice[]; truncated: boolean }
  | { status: 'waiting'; waitingFor: string[] }
  | { status: 'unavailable'; reason: string };
export interface FieldHandler {
  id: string;
  matches(spec: FieldSpec): boolean;
  kind(spec: FieldSpec): FieldKind;
  choices?(
    spec: FieldSpec,
    ctx: FieldContext,
    search?: string,
  ): Promise<ChoiceResult>;
  /** The reason the value is refused, in `ctx.language`. */
  validate(
    spec: FieldSpec,
    value: DraftValue,
    ctx: FieldContext,
  ): Promise<string | undefined>;
}

export const MAX_CHOICES = 200;

/**
 * First match wins: secrets and files first, the fallback last. A function, not
 * a constant, because the handler modules import from this one.
 */
const handlers = (): FieldHandler[] => [
  hiddenHandler,
  // Specific `ui:field` handlers go here.
  dynamicSelectHandler,
  standardHandler,
  unknownHandler,
];

export function handlerFor(spec: FieldSpec): FieldHandler {
  return handlers().find(h => h.matches(spec))!;
}
