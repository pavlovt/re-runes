// A rune file of `@re-runes/core/runes` in a folder that has no `react` of its own, as in a pnpm workspace.
import { expect, test } from 'vitest';
import { build } from 'vite';
import { buildApart } from '../../../core/test/runes/vite';
import reRunes from '../../src/vite';

test('is built with the packages of the app', { timeout: 60_000 }, async () => {
  const { code, resolved } = await buildApart(build, reRunes(), process.cwd(), (id) => id.startsWith('@re-runes/'));
  expect([...new Set(resolved)].sort()).toEqual(['@re-runes/react', '@re-runes/react/internal', '@re-runes/react/reactivity']);
  expect(code).not.toMatch(/\$state\(|@re-runes\/core/);
});
