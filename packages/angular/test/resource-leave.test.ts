// `clear()` just after the page that reads the resource was left, as packages/react/test/react/runes/resource-leave.test.tsx.
import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { resource, type Resource } from '../src/reactivity.ts';

// What has to appear is waited for: Angular renders in tasks of its own. `settle` is only for what must not happen after.
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 50));

const requests: AbortSignal[] = [];
const path = signal('/cart');
let cart: Resource<string>;

@Component({ selector: 'app-cart', template: `<p>{{ cart.current ?? 'loading' }}</p>` })
class Cart {
  cart = (cart = resource(({ signal }) => (requests.push(signal), Promise.resolve('two shirts')), { staleTime: Infinity }));
}

@Component({ selector: 'app-root', imports: [Cart], template: `@if (path() === '/cart') { <app-cart /> } @else { <p>home</p> }` })
class App {
  path = path;
}

it('asks for the page that was left: Angular renders the next page in a later task', async () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(App);
  fixture.autoDetectChanges();
  const shows = (text: string) =>
    vi.waitFor(() => expect(fixture.nativeElement.textContent).toContain(text), { timeout: 5000 });
  await shows('two shirts');
  expect(requests).toHaveLength(1);
  path.set('/');
  cart.clear();
  await shows('home');
  await settle();
  expect(requests).toHaveLength(2);
});
