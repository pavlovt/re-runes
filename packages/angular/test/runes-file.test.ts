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
import { transformed } from '../src/builders/hook';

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

it("what TypeScript reads names Angular's entry of another package, as if the file did", () => {
  const rune = (entry: string) =>
    `import { $state } from '@re-runes/core/runes';\nimport { bind } from '${entry}';\nexport const cart = $state({ n: 0 });\nexport const { query } = bind();`;
  const read = (entry: string, file = '/src/api.rune.ts') => transformed(() => rune(entry))(file);
  expect(read('some-package/re-runes')).toBe(read('some-package/re-runes/angular'));
  expect(read('some-package/re-runes')).toContain("'some-package/re-runes/angular'");
  // A plain file with no rune, and what is in a package.
  const plain = "import { bind } from 'some-package/re-runes';";
  expect(transformed(() => plain)('/src/http.ts')).toBe("import { bind } from 'some-package/re-runes/angular';");
  expect(transformed(() => plain)('/node_modules/x/http.ts')).toBe(plain);
});
