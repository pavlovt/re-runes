import { terminalWarnings } from '@re-runes/core/vite';
import { unplugin } from './unplugin.ts';

/**
 * `plugins: [reRunes(), react()]`. The compiler, and for Vite 5 to 7 the warnings of the browser in
 * the terminal (not in `unplugin.ts`: its filter skips `node_modules`, where Vite's client is).
 */
export default function reRunes(): { name: string }[] {
  return [unplugin.vite(), terminalWarnings()].flat();
}
