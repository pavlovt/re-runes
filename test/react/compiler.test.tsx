import { describe, expect, inject, test } from 'vitest';
import * as counter from './fixtures/counter';
import * as derived from './fixtures/derived';
import * as effects from './fixtures/effects';
import * as factories from './fixtures/factories';
import * as inputs from './fixtures/inputs';
import * as renderMode from './fixtures/render-mode';
import * as shared from './fixtures/shared';
import * as smoke from './fixtures/smoke';

const fixtures: Record<string, Record<string, unknown>> = {
  counter,
  derived,
  effects,
  factories,
  inputs,
  renderMode,
  shared,
  smoke,
};

describe.each(Object.entries(fixtures))('%s', (_, module) => {
  test('every component and hook was compiled', () => {
    const compiled = module.__reactCompiler as string[] | undefined;
    if (!inject('compiler')) {
      expect(compiled).toBeUndefined();
      return;
    }
    // A wrapped export is compiled under its hoisted name, with a `$`.
    const names = Object.keys(module).filter((name) => /^(?:[A-Z]|use)/.test(name));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(compiled!.some((c) => c === name || c === `${name}$`), name).toBe(true);
    }
  });
});
