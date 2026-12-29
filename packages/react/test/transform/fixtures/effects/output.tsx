import { update as $$update, useStateRune, useDerivedRune, useEffectRune, usePreEffectRune, effect as $$effect, useRuneScope, useModuleRune, withRunes as $$withRunes } from "@re-runes/react/internal";
import { useRef } from 'react';
import { untrack } from '@re-runes/react';
import { cart } from './cart.rune';
const useTitle$ = Title$;
export const Title = $$withRunes(function Title($$arg0: {
  title: string;
  user?: {
    name: string;
  };
}) {
  return useTitle$($$arg0);
});
function Title$({
  title,
  user
}: {
  title: string;
  user?: {
    name: string;
  };
}) {
  const $$scope = useRuneScope();
  const _cart = useModuleRune($$scope, cart, ["items"]);
  const clicks = useStateRune($$scope, 0);
  const heading = useDerivedRune($$scope, () => `${title} (${clicks.get()})`, [title]);
  const input = useRef<HTMLInputElement>(null);
  function describe() {
    return `${heading.get()}, ${_cart.get().items.length} for ${user?.name}`;
  }
  useEffectRune(() => {
    document.title = describe();
    return () => {
      document.title = '';
    };
  }, [title, user?.name], [title]);
  usePreEffectRune(() => {
    input.current!.dataset.clicks = String(clicks.get());
  }, [input]);
  useEffectRune(() => {
    const seen = untrack(() => clicks.get());
    $$effect(() => {
      console.log(seen, _cart.get().items.length);
    });
  }, []);
  return <input ref={input} onClick={() => $$update(clicks, 1)} />;
}
