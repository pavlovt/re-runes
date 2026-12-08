import { $effect, $state } from '@re-runes/react';

export const settings = $state({ theme: 'light' });

/** What an effect of the module itself has seen. */
export const mirrored: string[] = [];

export const stopMirror = $effect.root(() => {
  $effect(() => {
    mirrored.push(settings.theme);
  });
});
