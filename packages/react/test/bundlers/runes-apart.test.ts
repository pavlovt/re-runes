// A rune file of `@re-runes/core/runes` in a folder that has no `react` of its own, as in a pnpm workspace.
import { expect, test } from 'vitest';
import { build } from 'vite';
import { buildApart } from '../../../core/test/runes/vite';
import reRunes from '../../src/vite';

test.each([['with no package.json', []], ['that names the frameworks as optional peers', ['@re-runes/react', '@re-runes/vue', 'react', 'vue']]])('a folder %s is built with the packages of the app', { timeout: 60_000 }, async (_, peers) => {
  const { code, resolved } = await buildApart(build, reRunes(), process.cwd(), (id) => id.startsWith('@re-runes/'), peers);
  expect([...new Set(resolved)].sort()).toEqual(['@re-runes/react', '@re-runes/react/internal', '@re-runes/react/reactivity']);
  expect(code).not.toMatch(/optional-peer-dep|Could not resolve/);
  expect(code).not.toMatch(/\$state\(|@re-runes\/core/);
});
