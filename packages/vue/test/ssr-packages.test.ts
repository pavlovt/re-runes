// @vitest-environment node
// R-3: a component that a package ships compiled gives the items of a list out with Vue's own loop, which reads a reactive
// array without its proxy, and so without the guard. In a server build with such a package in the bundle.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { build, createServer, type InlineConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import reRunes from '../src/vite';

const files: Record<string, string> = {
  'state.rune.js': `
    import { $state } from '@re-runes/vue';
    export const shared = $state({ list: [{ n: 0 }, { n: 1 }] });
    export const outcomes = [];`,
  'Child.js': `
    import { h } from 'vue';
    import { outcomes } from './state.rune.js';
    export default {
      props: ['item'],
      setup(props) {
        try {
          props.item.n++;
          outcomes.push('allowed');
        } catch (error) {
          outcomes.push(/module-level state was changed/.test(error.message) ? 'refused' : String(error));
        }
        return () => h('i');
      },
    };`,
  'entry.js': `
    import { createSSRApp, h } from 'vue';
    import { renderToString } from 'vue/server-renderer';
    import * as lists from 'list-pkg';
    import Child from './Child.js';
    import { outcomes, shared } from './state.rune.js';
    export async function run(name) {
      outcomes.length = 0;
      const html = await renderToString(createSSRApp({ render: () => h(lists[name], { items: shared.list, of: Child }) }));
      return [html.replace(/<!--.*?-->/g, ''), ...outcomes];
    }`,
  'node_modules/list-pkg/package.json': '{ "name": "list-pkg", "version": "1.0.0", "type": "module", "exports": "./index.js" }',
  // As Vue's compiler writes it for a browser and for a server, and minified.
  'node_modules/list-pkg/index.js': `
    import { createBlock as _b, createElementBlock as _e, Fragment as _F, openBlock as _o, renderList as _renderList, resolveDynamicComponent as _r } from "vue"
    import{ssrRenderList as s,ssrRenderVNode as v}from"vue/server-renderer";import{createVNode as c,resolveDynamicComponent as r}from"vue";
    export const Client = { props: ['items', 'of'], render: (_ctx) => (_o(true), _e(_F, null, _renderList(_ctx.items, (item, i) => (_o(), _b(_r(_ctx.of), { key: i, item }, null, 8, ["item"]))), 128)) };
    export const Server={props:["items","of"],ssrRender(t,p,a){p("<!--[-->");s(t.items,(e,i)=>{v(p,c(r(t.of),{key:i,item:e},null),a)});p("<!--]-->")}};`,
};

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

let dir: string;
const config = (): InlineConfig => ({
  root: dir,
  configFile: false,
  logLevel: 'silent',
  plugins: [reRunes(), vue()],
  resolve: {
    alias: [
      { find: /^@re-runes\/core$/, replacement: source('../../core/src/index.ts') },
      { find: /^@re-runes\/vue$/, replacement: source('../src/index.ts') },
      { find: /^@re-runes\/vue\/internal$/, replacement: source('../src/internal.ts') },
    ],
  },
  ssr: { noExternal: ['list-pkg'] },
});

beforeAll(() => {
  dir = mkdtempSync(join(source('.'), '.packages-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const expected = ['<i></i><i></i>', 'refused', 'refused'];

describe('a `v-for` in a component that a package ships compiled', () => {
  it('is guarded in a server build', async () => {
    await build({ ...config(), build: { ssr: 'entry.js', outDir: 'out', rolldownOptions: { output: { entryFileNames: 'entry.mjs' } } } });
    const { run } = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'out/entry.mjs')).href);
    expect(await run('Client')).toEqual(expected);
    expect(await run('Server')).toEqual(expected);
  });

  it('is guarded in the dev server', async () => {
    const server = await createServer({ ...config(), server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' });
    try {
      const { run } = await server.ssrLoadModule('/entry.js');
      expect(await run('Client')).toEqual(expected);
      expect(await run('Server')).toEqual(expected);
    } finally {
      await server.close();
    }
  });
});
