// A mutation that settles before the component subscribes to it, or while it is
// hidden, is still what the component shows.
import { QueryClient } from '@tanstack/react-query';
import { Activity, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { act, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { useFactory } from '@re-runes/react';
import { createMutation, createQuery } from '../../src/query';

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('a mutation that settles between render and the passive effect shows its result', async () => {
  // No act: passive effects come after the mutation has settled.
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const was = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    const client = new QueryClient();
    let status = '';
    function Saves() {
      const save = useFactory(() => createMutation(() => ({ client, mutationFn: async () => 'ok' })));
      useLayoutEffect(() => {
        save.mutate(undefined as never);
      }, []);
      status = save.status;
      return <p>{save.status}</p>;
    }
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    root.render(<Saves />);
    await later(100);
    expect(host.textContent).toBe('success');
    expect(status).toBe('success');
    root.unmount();
    host.remove();
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = was;
  }
});

test('a mutation and a query that settle while an <Activity> is hidden show their result when it shows again', async () => {
  const client = new QueryClient();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let save: ReturnType<typeof createMutation<string, Error, void>>;
  function Both() {
    save = useFactory(() =>
      createMutation<string, Error, void>(() => ({
        client,
        mutationFn: async () => {
          await gate;
          return 'ok';
        },
      })),
    );
    const load = useFactory(() =>
      createQuery(() => ({
        client,
        queryKey: ['activity'],
        queryFn: async () => {
          await gate;
          return 'data';
        },
      })),
    );
    return <p data-testid="out">{`${save.status} ${load.status}`}</p>;
  }
  const App = ({ mode }: { mode: 'visible' | 'hidden' }) => (
    <Activity mode={mode}>
      <Both />
    </Activity>
  );
  const view = render(<App mode="visible" />);
  await act(async () => {
    save.mutate();
    await Promise.resolve();
  });
  expect(screen.getByTestId('out').textContent).toBe('pending pending');

  view.rerender(<App mode="hidden" />);
  await act(async () => {});
  await act(async () => {
    release();
    await later(50);
  });
  view.rerender(<App mode="visible" />);
  await act(async () => {
    await later(50);
  });
  expect(screen.getByTestId('out').textContent).toBe('success success');
});
