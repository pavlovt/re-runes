// A query made while a component renders, outside useFactory, is never stopped.
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { effectRoot } from '@re-runes/core';
import { useFactory } from '@re-runes/react';
import { createMutation, createQuery } from '../../src/query';

const client = new QueryClient();
const queryFn = () => Promise.resolve(1);
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
afterEach(() => warn.mockClear());

test('a query made in a render without useFactory says so', () => {
  function Leaky() {
    const query = createQuery(() => ({ client, queryKey: ['leaky'], queryFn }));
    return <p>{query.status}</p>;
  }
  render(<Leaky />);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('useFactory'));
});

test('so does a mutation', () => {
  function Leaky() {
    const mutation = createMutation(() => ({ client, mutationFn: queryFn }));
    return <p>{mutation.status}</p>;
  }
  render(<Leaky />);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('useFactory'));
});

test('a query in useFactory does not', () => {
  function Fine() {
    const query = useFactory(() => createQuery(() => ({ client, queryKey: ['fine'], queryFn })));
    return <p>{query.status}</p>;
  }
  render(<Fine />);
  expect(warn).not.toHaveBeenCalled();
});

test('a query at module level, or in an effect root, does not', () => {
  const stop = effectRoot(() => void createQuery(() => ({ client, queryKey: ['root'], queryFn })));
  createQuery(() => ({ client, queryKey: ['module'], queryFn }));
  expect(warn).not.toHaveBeenCalled();
  stop();
});
