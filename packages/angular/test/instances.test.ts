// What M62 found in React, for an instance that an effect uses and for one that hides a resource.
import { ApplicationRef, computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { Hidden, use } from './sources/instances.rune';

const tick = () => TestBed.inject(ApplicationRef).tick();

it('an effect that uses an instance runs again for what it read of it only', () => {
  const hidden = new Hidden();
  const log: string[] = [];
  TestBed.runInInjectionContext(() => use(hidden, log));
  tick();
  expect(log).toEqual(['open', 'text ']);
  hidden.hits = 7;
  tick();
  expect(log).toEqual(['open', 'text ']);
  hidden.text = 'a';
  tick();
  expect(log).toEqual(['open', 'text ', 'text a']);
});

it('a resource in a #private field starts when a component reads it through a getter', async () => {
  const hidden = new Hidden();
  const view = TestBed.runInInjectionContext(() => computed(() => hidden.data.current ?? 'loading'));
  expect(view()).toBe('loading');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(view()).toBe('answer');
});
