import { early, late, swapped } from './resource-hydration.rune';

export function Late() {
  return (
    <p data-testid="late">
      {late.loading ? 'loading' : 'done'}:{late.current}
    </p>
  );
}

export function Early() {
  return (
    <p data-testid="early">
      {early.loading ? 'loading' : 'done'}:{early.current}
    </p>
  );
}

export function A() {
  return <p data-testid="a">A {swapped.loading ? 'L' : 'D'}:{swapped.current}</p>;
}

export function B() {
  return <p data-testid="b">B {swapped.loading ? 'L' : 'D'}:{swapped.current}</p>;
}
