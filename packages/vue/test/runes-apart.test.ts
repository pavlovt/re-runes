// @vitest-environment node
// A rune file of `@re-runes/core/runes` in a folder that has no `vue` of its own, as in a pnpm workspace.
import { expect, it } from 'vitest';
import { build } from 'vite';
import { buildApart } from '../../core/test/runes/vite';
import reRunes from '../src/vite';

it('is built with the packages of the app', { timeout: 60_000 }, async () => {
  const { code, resolved } = await buildApart(build, reRunes(), process.cwd(), (id) => /^(@re-runes\/|vue)/.test(id));
  expect([...new Set(resolved)].sort()).toEqual(['@re-runes/vue/reactivity', 'vue']);
  expect(code).not.toMatch(/\$state\(|@re-runes\/core/);
});
