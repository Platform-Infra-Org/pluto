import type { KeyboardEvent } from 'react';

/**
 * Quota limits are whole numbers, 0 or more. A number input still accepts
 * "-", "+", ".", "," and "e" as keystrokes, so those are blocked as typed;
 * anything else that isn't digits (a paste) is ignored by `isWholeNumber`.
 */
export function blockNonDigits(e: KeyboardEvent<HTMLInputElement>) {
  if (['-', '+', '.', ',', 'e', 'E'].includes(e.key)) e.preventDefault();
}

/** True for '' (cleared) or digits only. */
export const isWholeNumber = (raw: string) => /^\d*$/.test(raw);
