// The request guard of `provideRunesServer()` with a real server render (`renderApplication`), in Node:
// TestBed's browser platform is not set up for this file (see vitest.config.ts).
import '@angular/compiler';
import { Component, provideZonelessChangeDetection, type EnvironmentProviders, type Type } from '@angular/core';
import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { provideRouter, RouterOutlet, type Routes } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());

const Home = Component({ selector: 'x-home', template: 'home' })(class {});
const Root = Component({ selector: 'app-root', template: '<router-outlet />', imports: [RouterOutlet] })(class {});

/** A fresh copy of the packages and of the state of start-up, and a way to render a url. */
async function server(routes: (lazy: Record<'route' | 'await' | 'matrix', () => Promise<Record<string, Type<unknown>>>>) => Routes) {
  const { provideRunesServer } = await import('@re-runes/angular/server');
  const state = await import('./sources/server-state');
  const lazy = {
    route: () => import('./sources/lazy-route.rune') as unknown as Promise<Record<string, Type<unknown>>>,
    await: () => import('./sources/lazy-await.rune') as unknown as Promise<Record<string, Type<unknown>>>,
    matrix: () => import('./sources/lazy-matrix.rune') as unknown as Promise<Record<string, Type<unknown>>>,
  };
  const providers: (EnvironmentProviders | ReturnType<typeof provideRouter>)[] = [
    provideZonelessChangeDetection(),
    provideServerRendering(),
    provideRunesServer(),
    provideRouter(routes(lazy)),
  ];
  const bootstrap = (context: BootstrapContext) => bootstrapApplication(Root, { providers }, context);
  const render = async (url: string) => renderApplication(bootstrap, { document: '<html><body><app-root></app-root></body></html>', url });
  return { ...state, render };
}

const plain = () => [{ path: '', component: Home }];
const lazyRoutes: Parameters<typeof server>[0] = (lazy) => [
  { path: '', component: Home },
  { path: 'lazy', loadComponent: () => lazy.route().then((m) => m['Lazy']!) },
  { path: 'init', loadComponent: () => lazy.route().then((m) => m['WithInit']!) },
  { path: 'wait', loadComponent: () => lazy.await().then((m) => m['Lazy']!) },
  { path: 'matrix', loadComponent: () => lazy.matrix().then((m) => m['Lazy']!) },
];

describe('after a render (SEC-2)', () => {
  it('a write to module state is allowed in the same function', async () => {
    const { render, startup } = await server(plain);
    const html = await render('/');
    expect(html).toContain('home');
    expect(() => startup.n++).not.toThrow();
    expect(startup.n).toBe(1);
  });

  it('regression guard: a write is allowed in a handler that awaited the render, and after a later task', async () => {
    const { render, startup } = await server(plain);
    const handler = async () => {
      await render('/');
      await new Promise((resolve) => setTimeout(resolve, 5));
      startup.n++;
      return startup.n;
    };
    expect(await handler()).toBe(1);
  });
});

describe('start-up state during a render', () => {
  it('is refused, in each of 4 concurrent renders', async () => {
    const { render, log } = await server(lazyRoutes);
    // Load the module once, so that the four renders only render.
    await render('/lazy');
    log.length = 0;
    const pages = await Promise.all(['/lazy', '/lazy', '/lazy', '/lazy'].map((url) => render(url)));
    expect(pages.every((page) => page.includes('lazy'))).toBe(true);
    expect(log.filter((line) => line === 'render: start-up state: refused')).toHaveLength(4);
    expect(log.filter((line) => line.includes('allowed'))).toEqual([]);
  });
});

describe('a lazy route that is first loaded while a request renders (SEC-1)', () => {
  it('may write to its own state in its body; a write in the render is refused, in each request', async () => {
    const { render, log, startup } = await server(lazyRoutes);
    expect(await render('/lazy')).toContain('lazy');
    expect(log).toEqual([
      'body: own state: allowed',
      'body: start-up state: allowed',
      'render: module state of the route: refused',
      'render: start-up state: refused',
    ]);
    log.length = 0;
    expect(await render('/lazy')).toContain('lazy');
    expect(log).toEqual(['render: module state of the route: refused', 'render: start-up state: refused']);
    // The write of the body to start-up state stayed; the ones of the render did not.
    expect(startup.n).toBe(1);
  });

  it('regression guard: state made in ngOnInit is the request’s, and may be written in the render', async () => {
    const { render, log } = await server(lazyRoutes);
    expect(await render('/init')).toContain('init');
    expect(log).toContain('render: state made in ngOnInit: allowed');
    log.length = 0;
    expect(await render('/init')).toContain('init');
    expect(log).toEqual(['render: state made in ngOnInit: allowed', 'ngOnInit ran']);
  });

  it('with a top-level await: the route renders, the writes after the await pass, the render write is refused', async () => {
    const { render, log } = await server(lazyRoutes);
    expect(await render('/wait')).toContain('lazy');
    expect(log).toEqual([
      'body: before the await: allowed',
      'body: after the await: allowed',
      'body: start-up state after the await: allowed',
      'body ran to its end',
      'render: module state of the route: refused',
      'render: start-up state: refused',
    ]);
  });
});

describe('each way to make module state in a lazy route that is first loaded while a request renders', () => {
  it('a handle with a function that writes it, an instance with rune fields, a ReactiveMap: written in a render, refused', async () => {
    const { render, log } = await server(lazyRoutes);
    expect(await render('/matrix')).toContain('matrix');
    expect(log).toEqual([
      'body: handle: allowed',
      'body: instance: allowed',
      'body: ReactiveMap: allowed',
      'render: handle: refused',
      'render: instance: refused',
      'render: ReactiveMap: refused',
    ]);
    log.length = 0;
    expect(await render('/matrix')).toContain('matrix');
    expect(log).toEqual(['render: handle: refused', 'render: instance: refused', 'render: ReactiveMap: refused']);
  });
});
