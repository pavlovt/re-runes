import { ownRunes, stateReload, terminalWarnings } from '@re-runes/core/vite';
import type { Options } from './options.ts';
import { scripts } from './transform/index.ts';
import { PACKAGE } from './transform/names.ts';
import { unplugin } from './unplugin.ts';

/**
 * `plugins: [reRunes(), react()]`. The compiler, and for Vite 5 to 7 the warnings of the browser in
 * the terminal (not in `unplugin.ts`: its filter skips `node_modules`, where Vite's client is).
 */
export default function reRunes(options?: Options): { name: string }[] {
  return [ownRunes(PACKAGE, 'react', scripts), stateReload(scripts), unplugin.vite(options), terminalWarnings()].flat();
}
