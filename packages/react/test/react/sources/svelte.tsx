// The components of the Svelte rune samples (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples, MIT), written for React. Each one
// is named after its sample.
import { $derived, $effect, $state } from '@re-runes/react';
import {
  addNumber,
  assigned,
  both,
  boxed,
  bump,
  counter,
  deep,
  doubler,
  inner,
  outerState,
  ping,
  privateCounter,
  shown,
} from './svelte-store.rune';

export const log: unknown[] = [];

export function Proxy() {
  const object = $state({ count: 0 });
  return <button onClick={() => (object.count += 1)}>clicks: {object.count}</button>;
}

export function ProxyArray() {
  const array = $state([1, 2, 3]);
  const sum = $derived(array.reduce((a, b) => a + b, 0));
  return (
    <>
      <button onClick={() => array.push(array.length + 1)}>
        {array.join(' + ')} = {sum}
      </button>
      <button onClick={() => (array.length = 1)}>clear</button>
      <button onClick={() => array.reverse()}>reverse</button>
      {array.map((n) => (
        <span key={n}>{n}</span>
      ))}
      <strong>array[1]: {array[1]}</strong>
    </>
  );
}

export function ProxyCyclical() {
  const pong = ping.pong as { ping: { pong: { ping: { pong: { pang: string } } } }; pang: string };
  return <button onClick={() => (ping.pong!.pang = 'goodbye!')}>{pong.ping.pong.ping.pong.pang}</button>;
}

// An object that holds itself, given to `$state` as it is (it overflowed the stack once).
export function ProxyCyclicalRaw() {
  const start: { pong?: { ping: unknown; pang: string } } = {};
  start.pong = { ping: start, pang: 'hello!' };
  const ping = $state(start);
  const pong = ping.pong as { ping: { pong: { ping: { pong: { pang: string } } } }; pang: string };
  return <button onClick={() => (ping.pong!.pang = 'goodbye!')}>{pong.ping.pong.ping.pong.pang}</button>;
}

export function ProxyDeep() {
  const object = $state({ foo: { bar: { baz: 1 } } });
  return (
    <>
      <button onClick={() => (object.foo.bar.baz += 1)}>{object.foo.bar.baz}</button>
      <button onClick={() => (object.foo.bar = { baz: object.foo.bar.baz * 2 })}>double</button>
    </>
  );
}

export function ProxyNested() {
  return <button onClick={() => (inner.count += 1)}>clicks: {outerState.outer.inner.count}</button>;
}

export function ProxyNotShared() {
  const obj = { count: 0 };
  const a = $state(obj);
  const b = $state(obj);
  return (
    <>
      <button onClick={() => (a.count += 1)}>{a.count}</button>
      <button onClick={() => (b.count += 1)}>{b.count}</button>
    </>
  );
}

export function StateDeleteProperty() {
  const numbers = $state<Record<string, number>>({ a: 1, b: 2, c: 3 });
  return (
    <>
      <button onClick={() => (numbers.b = 2)}>set</button>
      <button onClick={() => delete numbers.b}>delete</button>
      <p>{Object.keys(numbers).join(',')}</p>
      <p>{JSON.stringify(numbers)}</p>
    </>
  );
}

export function StateUndefined() {
  let foo = $state<string>();
  return <button onClick={() => (foo = 'foo')}>{foo}</button>;
}

export function StateSnapshot() {
  const items = $state([{ a: 0 }]);
  // The sample takes the snapshot once, when the component starts. A component runs on
  // every render, so the initial value of a `$state` is what is computed once.
  const start = $state($state.snapshot(items));
  return (
    <>
      <span data-testid="start">{JSON.stringify(start)}</span>
      <button onClick={() => items.push({ a: items.length })}>
        {JSON.stringify(structuredClone($state.snapshot(items)))}
      </button>
    </>
  );
}

export function DerivedCascade() {
  let shouldShow01 = $state(false);
  const der1 = $derived(shouldShow01);
  // der2 must depend on der1 and its output shouldn't change
  const der2 = $derived(typeof der1 === 'string');
  const der3 = $derived(der2 ? '1' : '0');
  // der3 must be read before der1
  const der4 = $derived(der3 + (der1 ? '1' : '0'));
  return <button onClick={() => (shouldShow01 = true)}>{der4}</button>;
}

export function DerivedCleanupOldValue() {
  let count = $state(1);
  const squared = $derived(count * count);
  $effect(() => {
    log.push(`count: ${count}`);
    return () => {
      log.push(`squared: ${squared}`);
    };
  });
  return (
    <>
      <button onClick={() => count++}>increment</button>
      <p>count: {count}</p>
      {count % 2 === 0 && <p id="squared">squared: {squared}</p>}
    </>
  );
}

// The sample destructures the derived, which re-runes does not allow: it reads a key.
export function DerivedDependencies() {
  let data = $state<{ event?: { author: string; body: string } }>({
    event: { author: 'John Doe', body: 'Body' },
  });
  const event = $derived(data.event);
  return (
    <>
      {event && (
        <>
          <h1>{event.author}</h1>
          <p>{event.body}</p>
        </>
      )}
      <button onClick={() => (data = {})}>hide</button>
      <button onClick={() => (data = { event: { author: 'John Doe', body: 'Body' } })}>show</button>
    </>
  );
}

export function DerivedDependencies2() {
  let a = $state(true);
  let b = $state<{ c: boolean } | null>({ c: true });
  const x = $derived(b);
  return (
    <>
      <button onClick={() => (a = !a)}>toggle a</button>
      <button onClick={() => (b = b ? null : { c: true })}>toggle b</button>
      {x && (
        <span>
          {String(a)}/{String(x.c)}/{String(x.c)}
        </span>
      )}
    </>
  );
}

export function DerivedDisconnect() {
  const items = [
    { id: 1, name: 'a' },
    { id: 2, name: 'b' },
    { id: 3, name: 'c' },
    { id: 4, name: 'd' },
  ];
  let currentId = $state(1);
  const currentItem = $derived(items.find((item) => item.id === currentId));
  let visible = $state(true);
  return (
    <main>
      {visible && (
        <>
          <div>Current ID: {currentId}</div>
          <div>Name: {currentItem!.name}</div>
          {items.map((item) => (
            <div key={item.id}>
              <button onClick={() => (currentId = item.id)}>{item.name}</button>
            </div>
          ))}
        </>
      )}
      <hr />
      <div>
        <button onClick={() => (visible = !visible)}>Show / Hide</button>
      </div>
    </main>
  );
}

export function DerivedStaleValue() {
  let count = $state(0);
  const derived = $derived(Math.floor(count / 2));
  const derived2 = $derived(derived * 2);
  $effect(() => {
    log.push(derived2);
  });
  return <button onClick={() => (count += 1)}>clicks: {count}</button>;
}

export function DerivedWriteReadWriteRead() {
  let x = $state(1);
  let y = $state(1);
  const z = $derived(x * y);
  return (
    <button
      onClick={() => {
        x = 0;
        // Reading a derived and then setting another source that makes the same value
        // must not stop what shows it from updating.
        z;
        y = 0;
      }}
    >
      {z}
    </button>
  );
}

export function DerivedDirect() {
  let count = $state(0);
  const double = $derived(count * 2);
  return <button onClick={() => count++}>{double}</button>;
}

export function DerivedFn() {
  let count = $state(0);
  const double = $derived.by(() => count * 2);
  return <button onClick={() => count++}>{double}</button>;
}

export function DerivedProxy() {
  let count = $state(0);
  const double = $derived({
    get value() {
      return count * 2;
    },
    set value(c: number) {
      count = c / 2;
    },
  });
  return (
    <>
      <button onClick={() => count++}>
        {count} / {double.value}
      </button>
      <button onClick={() => (double.value += 2)}>
        {count} / {double.value}
      </button>
    </>
  );
}

export function ClassCounter() {
  return <button onClick={() => counter.count++}>{counter.count}</button>;
}

export function ClassMultiply() {
  return <button onClick={() => (counter.count *= 2)}>{counter.count}</button>;
}

export function ClassDerived() {
  return (
    <>
      <button onClick={() => doubler.count++}>{doubler.count}</button>
      <p>doubled: {doubler.doubled}</p>
    </>
  );
}

export function ClassProxy() {
  return <button onClick={() => boxed.count.count++}>{boxed.count.count}</button>;
}

export function ClassPrivate() {
  return <button onClick={() => privateCounter.count++}>{privateCounter.count}</button>;
}

export function ClassPublicPrivate() {
  return (
    <>
      <button onClick={() => both.count++}>{both.count}</button>
      <button onClick={both.increment}>{both.secretCount}</button>
    </>
  );
}

export function ClassDeepUpdate() {
  return (
    <>
      <button onClick={() => deep.container.count++}>
        {deep.container.count} / {deep.privateCount}
      </button>
      <button onClick={() => deep.increment()}>
        {deep.container.count} / {deep.privateCount}
      </button>
    </>
  );
}

export function ClassConstructor() {
  return <button onClick={assigned.increment}>{assigned.doubled}</button>;
}

export function DerivedReadOutsideReaction() {
  return (
    <>
      <button onClick={bump}>+1</button>
      <button onClick={addNumber}>add number</button>
      <p>{shown.products.join(', ')}</p>
    </>
  );
}
