// $inspect.trace logs why an effect or a derived runs.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Traced } from '../sources/trace';

test('logs the first run, then what changed before each run', () => {
  const lines: unknown[][] = [];
  const spies = (['log', 'groupCollapsed', 'groupEnd'] as const).map((name) =>
    vi.spyOn(console, name).mockImplementation((...args: unknown[]) => void lines.push([name, ...args])),
  );
  render(<Traced />);
  fireEvent.click(screen.getByRole('button', { name: 'count' }));
  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  for (const spy of spies) spy.mockRestore();
  const changed = (label: string, name: string, value: unknown) => [
    ['groupCollapsed', `${label}: ran again, because this changed`],
    ['log', name, value],
    ['groupEnd'],
  ];
  expect(lines).toEqual([
    ['log', 'size: first run'],
    ['log', 'totals: first run'],
    ...changed('totals', '$state', 2),
    ...changed('size', 'length', 2),
    ...changed('totals', '$derived', 2),
  ]);
});
