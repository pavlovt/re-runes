import { update as $$update, accessors as $$accessors, useStateRune, useDerivedRune, useEffectRune, useRuneScope, withRunes as $$withRunes } from "@re-runes/react/internal";
const UseStep$ = $$withRunes(function useStep(by: number) {
  return useStep$(by);
});
const useStep = UseStep$;
const useCounter$ = Counter$;
export const Counter = $$withRunes(function Counter($$arg0: {
  log: number[];
}) {
  return useCounter$($$arg0);
});
function useStep$(by: number) {
  const $$scope = useRuneScope();
  const steps = useStateRune($$scope, 0);
  return $$accessors({
    next: () => steps.set(steps.get() + by)
  }, {
    steps: {
      get() {
        return steps.get();
      }
    }
  });
}
function Counter$({
  log
}: {
  log: number[];
}) {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 0);
  const double = useDerivedRune($$scope, () => n.get() * 2, []);
  const step = useStep(2);
  useEffectRune(() => {
    log.push(n.get());
  }, [log]);
  return <button onClick={() => {
    $$update(n, 1);
    step.next();
  }}>
      {n.get()} / {double.get()} / {step.steps}
    </button>;
}