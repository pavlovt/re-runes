import { $state } from '@re-runes/vue';
import { resourceGroup } from '@re-runes/vue/reactivity';

/** What the last failed request is told with, for one banner. */
export const failures = $state({ message: '' });

/** Every resource of the shop is in it, so no component watches for errors on its own. */
export const requests = resourceGroup('requests', {
  onError: (_error, name) => {
    failures.message = `Could not load: ${name}`;
  },
});

export function dismiss() {
  failures.message = '';
}
