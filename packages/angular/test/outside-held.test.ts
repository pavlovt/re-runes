// A value that `createSubscriber` follows, in the fields of a class.
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { Holder, store } from './sources/outside-held.rune';

const SHOWS = '{{ x.work.n }} {{ x.deep.n }} {{ x.n }} {{ x.got }} {{ x.called() }}';

@Component({ selector: 'app-own', template: SHOWS })
class Own {
  x = new Holder();
}
@Component({ selector: 'app-shared', template: SHOWS })
class Shared {
  x = store;
}

const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  TestBed.tick();
};

it.each([
  ['an instance of a component', Own],
  ['an instance of a module', Shared],
])('a field, a $derived, a getter and a method of %s', async (_, Page) => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent<Own | Shared>(Page);
  const { from } = fixture.componentInstance.x;
  await settle();
  const text = () => (fixture.nativeElement as HTMLElement).textContent!.trim();
  expect(text()).toBe('0 0 0 0 0');
  for (const n of [1, 2]) {
    from.write(n);
    await settle();
    expect(text()).toBe([n, n, n, n, n].join(' '));
  }
  expect(from.log).toEqual({ starts: 1, stops: 0 });
  fixture.destroy();
  // What a module made is followed for ever, as every value of `createSubscriber` there.
  expect(from.log.stops).toBe(Page === Own ? 1 : 0);
});
