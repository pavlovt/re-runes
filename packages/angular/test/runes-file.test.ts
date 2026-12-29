// A rune file that imports from `@re-runes/core/runes`, as Angular runs it.
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { ended, steps } from '../../core/test/runes/index';
import { shown } from '../../core/test/runes/store.rune';
import * as runes from '../../core/src/runes';
import * as reactivity from '../../core/src/runes-reactivity';
import * as window from '../../core/src/runes-window';
import * as ownRunes from '../src/index';
import * as ownReactivity from '../src/reactivity';
import * as ownWindow from '../src/window';

@Component({ template: '{{ shown() }}' })
class Page {
  shown = shown;
}

it('one rune file for every framework', async () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(Page);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  };
  await settle();
  expect(fixture.nativeElement.textContent).toBe('0 - closed true none');
  for (const [name, step, text] of steps) {
    step();
    await settle();
    expect(fixture.nativeElement.textContent, name).toBe(text);
  }
  expect(ended()).toEqual({ asked: ['saved'], logged: [0, 2] });
});

it('the package has every name of `@re-runes/core/runes`, with a type that fits', () => {
  // A name that is missing here, or is of another type, is a type error.
  const all: [typeof runes, typeof reactivity, typeof window] = [ownRunes, ownReactivity, ownWindow];
  for (const [i, shared] of [runes, reactivity, window].entries()) {
    expect(Object.keys(all[i]!)).toEqual(expect.arrayContaining(Object.keys(shared)));
  }
});
