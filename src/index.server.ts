// `re-runes` under the `react-server` condition. A Server Component renders once,
// so a factory is simply called.
export * from './runes';

export function useFactory<T>(create: () => T): T {
  return create();
}
