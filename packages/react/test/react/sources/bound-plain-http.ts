import { bindResource } from '@re-runes/react/reactivity';

/** The client is named in a plain file, as an app does in its `http.ts`. */
export const resource = bindResource({ send: async (call: string) => call });
