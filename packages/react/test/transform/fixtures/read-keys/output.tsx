import { useEffectRune, useRuneScope, useModuleRune, withRunes as $$withRunes } from "@re-runes/react/internal";
// Which keys of shared state each component reads while rendering. With none
// listed, the component follows all of it.
import { useState } from 'react';
import { app, save } from './app.rune';

// Keys: property reads, also optional and with a literal key, and destructuring.
const useReads$ = Reads$;
export const Reads = $$withRunes(function Reads() {
  return useReads$();
});
const useOnlyHandlers$ = OnlyHandlers$;
export const OnlyHandlers = $$withRunes(function OnlyHandlers() {
  return useOnlyHandlers$();
});
const useNamedHandler$ = NamedHandler$;
export const NamedHandler = $$withRunes(function NamedHandler() {
  return useNamedHandler$();
});
const useCallbacks$ = Callbacks$;
export const Callbacks = $$withRunes(function Callbacks($$arg0: {
  ids: number[];
}) {
  return useCallbacks$($$arg0);
});
const useComputed$ = Computed$;
export const Computed = $$withRunes(function Computed($$arg0: {
  key: 'a' | 'b';
  row?: {
    id: string;
  };
}) {
  return useComputed$($$arg0);
});
const useAsked$ = Asked$;
export const Asked = $$withRunes(function Asked($$arg0: {
  id: string;
}) {
  return useAsked$($$arg0);
});
const useAskedInLoop$ = AskedInLoop$;
export const AskedInLoop = $$withRunes(function AskedInLoop($$arg0: {
  ids: string[];
}) {
  return useAskedInLoop$($$arg0);
});
const useInLoop$ = InLoop$;
export const InLoop = $$withRunes(function InLoop($$arg0: {
  ids: string[];
}) {
  return useInLoop$($$arg0);
});
const useOfState$ = OfState$;
export const OfState = $$withRunes(function OfState() {
  return useOfState$();
});
const useOfRef$ = OfRef$;
export const OfRef = $$withRunes(function OfRef($$arg0: {
  box: {
    current: string;
  };
}) {
  return useOfRef$($$arg0);
});
const useAfterReturn$ = AfterReturn$;
export const AfterReturn = $$withRunes(function AfterReturn($$arg0: {
  id: string | null;
}) {
  return useAfterReturn$($$arg0);
});
const usePassed$ = Passed$;
export const Passed = $$withRunes(function Passed() {
  return usePassed$();
});
const useGiven$ = Given$;
export const Given = $$withRunes(function Given() {
  return useGiven$();
});
const useSpread$ = Spread$;
export const Spread = $$withRunes(function Spread() {
  return useSpread$();
});
const useRest$ = Rest$;
export const Rest = $$withRunes(function Rest() {
  return useRest$();
});
const useLoop$ = Loop$;
export const Loop = $$withRunes(function Loop() {
  return useLoop$();
});
const UseApp$ = $$withRunes(function useApp() {
  return useApp$();
});
export const useApp = UseApp$;
function Reads$() {
  const $$scope = useRuneScope();
  const _app = useModuleRune($$scope, app, ["0", "theme", "title", "user", "user-id"]);
  const {
    theme,
    'user-id': id
  } = _app.get();
  return <p>
      {_app.get().user?.name} {_app.get()['title']} {_app.get()[0]} {theme} {id}
    </p>;
}

// Reads in an event handler do not count: here none are read while rendering.
function OnlyHandlers$() {
  const $$scope = useRuneScope();
  return <button onClick={() => app.items.push('x')} onKeyDown={() => save(app)} />;
}

// Also in a function that only event handlers name, and a write there is no mutation in a render.
function NamedHandler$() {
  const $$scope = useRuneScope();
  const _app2 = useModuleRune($$scope, app, ["theme"]);
  const {
    theme
  } = _app2.get();
  const click = () => {
    app.count++;
    app.theme = 'dark';
    delete app.user;
  };
  return <button onClick={click}>{theme}</button>;
}

// In a function that rendering calls, they do; in an effect too.
function Callbacks$({
  ids
}: {
  ids: number[];
}) {
  const $$scope = useRuneScope();
  const _app3 = useModuleRune($$scope, app, ["count", "labels"]);
  useEffectRune(() => console.log(_app3.get().count), []);
  return <ul>{ids.map(id => <li key={id}>{_app3.get().labels}</li>)}</ul>;
}

// Keys: computed from what the component is given, or has before its first return.
function Computed$({
  key,
  row
}: {
  key: 'a' | 'b';
  row?: {
    id: string;
  };
}) {
  const $$scope = useRuneScope();
  const [tab] = useState('x');
  const _app4 = useModuleRune($$scope, app, [key, row?.id, `tab-${tab}`]);
  return <p>
      {_app4.get()[key]} {row && _app4.get()[row.id]} {_app4.get()[`tab-${tab}`]}
    </p>;
}

// What a map is asked for. `get` and `has` are all that is read of it.
function Asked$({
  id
}: {
  id: string;
}) {
  const $$scope = useRuneScope();
  const _app5 = useModuleRune($$scope, app, ["get", "has"], [id, 'none']);
  return <p>{_app5.get().has(id) ? _app5.get().get(id as never)!.name : _app5.get().get('none')}</p>;
}

// All of a map: one call has a key that is not known in time.
function AskedInLoop$({
  ids
}: {
  ids: string[];
}) {
  const $$scope = useRuneScope();
  const _app6 = useModuleRune($$scope, app, ["get"]);
  return <p>{_app6.get().get('a') + ids.map(id => _app6.get().get(id)).join()}</p>;
}

// All of it: a key of a loop, of other state, of a ref, or one that comes after a return.
function InLoop$({
  ids
}: {
  ids: string[];
}) {
  const $$scope = useRuneScope();
  const _app7 = useModuleRune($$scope, app);
  return <p>{ids.map(id => _app7.get()[id])}</p>;
}
function OfState$() {
  const $$scope = useRuneScope();
  const _app8 = useModuleRune($$scope, app);
  return <p>{_app8.get()[_app8.get().selected]}</p>;
}
function OfRef$({
  box
}: {
  box: {
    current: string;
  };
}) {
  const $$scope = useRuneScope();
  const _app9 = useModuleRune($$scope, app);
  useEffectRune(() => console.log(_app9.get()[box.current]), [box]);
  return <p>box</p>;
}
function AfterReturn$({
  id
}: {
  id: string | null;
}) {
  const $$scope = useRuneScope();
  const _app0 = useModuleRune($$scope, app);
  if (!id) return null;
  const key = id.trim();
  return <p>{_app0.get()[key]}</p>;
}

// All of it: passed on.
function Passed$() {
  const $$scope = useRuneScope();
  const _app1 = useModuleRune($$scope, app);
  return <Child value={_app1.get()} />;
}

// All of it: given to a function while rendering.
function Given$() {
  const $$scope = useRuneScope();
  const _app10 = useModuleRune($$scope, app);
  return <p>{Object.keys(_app10.get()).length}</p>;
}

// All of it: spread, also in JSX.
function Spread$() {
  const $$scope = useRuneScope();
  const _app11 = useModuleRune($$scope, app);
  const copy = {
    ..._app11.get()
  };
  return <Child {..._app11.get()} value={copy} />;
}

// All of it: the rest of a destructuring.
function Rest$() {
  const $$scope = useRuneScope();
  const _app12 = useModuleRune($$scope, app);
  const {
    theme,
    ...others
  } = _app12.get();
  return <Child value={others} label={theme} />;
}

// All of it: iterated.
function Loop$() {
  const $$scope = useRuneScope();
  const _app13 = useModuleRune($$scope, app);
  const keys: string[] = [];
  for (const key in _app13.get()) keys.push(key);
  return <p>{keys.join()}</p>;
}

// All of it: a custom hook that returns it.
function useApp$() {
  const $$scope = useRuneScope();
  const _app14 = useModuleRune($$scope, app);
  return _app14.get();
}
function Child(props: {
  value: object;
  label?: string;
}) {
  return <p>{JSON.stringify(props)}</p>;
}
