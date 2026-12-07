import { useModuleRune, useRuneScope, useStateRune, withRunes } from '../../../src/internal';
import { profile } from './store';

function Inputs$() {
  const $$scope = useRuneScope();
  const text = useStateRune($$scope, 'abc');
  const form = useStateRune($$scope, { name: 'abc' });
  const p = useModuleRune($$scope, profile);
  return (
    <div>
      <input aria-label="primitive" value={text.get()} onChange={(e) => text.set(e.target.value)} />
      <input
        aria-label="object"
        value={form.get().name}
        onChange={(e) => (form.get().name = e.target.value)}
      />
      <input
        aria-label="module"
        value={p.get().name}
        onChange={(e) => (p.get().name = e.target.value)}
      />
    </div>
  );
}
export const Inputs = withRunes(Inputs$);
