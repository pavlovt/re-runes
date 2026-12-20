// Audit M48 (NG-8): `followed()` ran its source more often than needed, `provideRunes` stayed
// hydrating when the app failed to become stable, and `searchParam` had no overload for `default: null`.
import { ApplicationInitStatus, ApplicationRef, Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';
import { isHydrating } from '@re-runes/core';
import { resource, searchParam } from '../src/reactivity.ts';
import { provideRunes } from '../src/index.ts';

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a resource whose source reads signals (NG-8)', () => {
  it('does not run the source again for a change that leaves its value as it was', async () => {
    const number = signal(1);
    const big = computed(() => (number() > 5 ? 'big' : 'small'));
    let reads = 0;
    let fetches = 0;
    const data = resource(
      () => (reads++, big()),
      async (value: string) => (fetches++, value),
    );
    @Component({ selector: 'c-followed', template: `{{ data.current }}` })
    class C {
      data = data;
    }
    const fixture = TestBed.createComponent(C);
    fixture.detectChanges();
    await wait(50);
    expect(fetches).toBe(1);
    const base = reads;
    // What the source reads changed, but not what it gives.
    number.set(2);
    await wait();
    expect(reads - base).toBe(0);
    expect(fetches).toBe(1);
    number.set(10);
    await wait();
    expect(fetches).toBe(2);
    fixture.destroy();
  });
});

describe('provideRunes (NG-8)', () => {
  it('stops hydrating when the app does not become stable, and leaves no unhandled rejection', async () => {
    document.body.innerHTML = '<app-root ng-server-context="ssr"></app-root>';
    TestBed.configureTestingModule({
      providers: [provideRunes(), { provide: ApplicationRef, useValue: { whenStable: () => Promise.reject(new Error('no bootstrap')) } }],
    });
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', record);
    await TestBed.inject(ApplicationInitStatus).donePromise;
    await wait();
    process.off('unhandledRejection', record);
    expect(isHydrating()).toBe(false);
    expect(unhandled).toEqual([]);
  });
});

describe('searchParam (NG-8)', () => {
  it('takes `default: null`, as the one in core does', () => {
    const maybe = searchParam('q', { default: null });
    expectTypeOf(maybe.current).toEqualTypeOf<string | null>();
    expect(maybe.current).toBe(null);
  });
});
