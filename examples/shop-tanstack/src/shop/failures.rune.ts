import { $state } from '@re-runes/react';

/** What the last failed request is told with, for one banner. */
export const failures = $state({ message: '' });

export function dismiss() {
  failures.message = '';
}
