import { resource } from '@re-runes/react/reactivity';

type Log = { signal: AbortSignal; answer: (text: string) => void }[];

function manual(log: Log) {
  return (_: number, { signal }: { signal: AbortSignal }) =>
    new Promise<string>((resolve) => {
      log.push({ signal, answer: (text) => resolve(text) });
    });
}

export const lateRequests: Log = [];
export const late = resource(() => 1, manual(lateRequests), { initial: 'seed' });

export const earlyRequests: Log = [];
export const early = resource(() => 1, manual(earlyRequests), { initial: 'seed' });

export const swapRequests: Log = [];
export const swapped = resource(() => 1, manual(swapRequests));
