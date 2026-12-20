// Audit M48 (NG-7): the bridge of `url.searchParams` went on after the component that made the URL had gone.
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReactiveURL } from '../src/reactivity.ts';

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** How often the bridge of the params reads `params.toString()`. */
let toStrings = 0;
const original = URLSearchParams.prototype.toString;
function countToString(): void {
  toStrings = 0;
  vi.spyOn(URLSearchParams.prototype, 'toString').mockImplementation(function (this: URLSearchParams) {
    // Core calls it too, when it writes: only a call that comes straight from the bridge counts.
    if (new Error().stack?.split('\n').slice(1, 5).join().includes('angular/src/bridge')) toStrings++;
    return original.call(this);
  });
}

afterEach(() => vi.restoreAllMocks());

describe('the searchParams of a ReactiveURL (NG-7)', () => {
  it('stop with the component that made the URL', async () => {
    let url!: ReactiveURL;
    @Component({ selector: 'c-url', template: `{{ v }}` })
    class C {
      constructor() {
        url = new ReactiveURL('https://x.test/?a=1');
      }
      get v() {
        return url.searchParams.get('a');
      }
    }
    const fixture = TestBed.createComponent(C);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('1');
    fixture.destroy();
    await wait();
    countToString();
    url.search = '?a=2';
    await wait();
    url.search = '?a=3';
    await wait();
    expect(toStrings).toBe(0);
  });

  it('do not start when they are first read after the component has gone', async () => {
    let url!: ReactiveURL;
    @Component({ selector: 'c-url2', template: `{{ url.href }}` })
    class C {
      constructor() {
        url = new ReactiveURL('https://x.test/?a=1');
      }
      get url() {
        return url;
      }
    }
    const fixture = TestBed.createComponent(C);
    fixture.detectChanges();
    fixture.destroy();
    await wait();
    countToString();
    void url.searchParams.get('a');
    url.search = '?a=2';
    await wait();
    url.search = '?a=3';
    await wait();
    expect(toStrings).toBe(0);
  });
});
