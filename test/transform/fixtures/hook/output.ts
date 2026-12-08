import { accessors as $$accessors, useStateRune, useDerivedRune, useRuneScope, withRunes as $$withRunes } from "@re-runes/react/internal";
import { useEffect } from 'react';
import { useFactory } from '@re-runes/react';
import { createCounter } from './counter.rune';
const UseCounter$ = $$withRunes(function useCounter(...$$args) {
  return useCounter$(...$$args);
});
export const useCounter = UseCounter$;
function useCounter$(step: number) {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const double = useDerivedRune($$scope, () => count.get() * 2, []);
  useEffect(() => {
    count.set(0);
  }, [step]);
  return $$accessors({
    step,
    increment: () => count.set(count.get() + step),
    nested: $$accessors({}, {
      double: {
        get(): number {
          return double.get();
        }
      }
    })
  }, {
    count: {
      get() {
        return count.get();
      },
      set(next: number) {
        count.set(next);
      }
    }
  });
}
function useStarted$(start: number) {
  const $$scope = useRuneScope();
  return useFactory(() => createCounter(start));
}
const UseStarted$ = $$withRunes(function useStarted(...$$args) {
  return useStarted$(...$$args);
});
export const useStarted = UseStarted$;
