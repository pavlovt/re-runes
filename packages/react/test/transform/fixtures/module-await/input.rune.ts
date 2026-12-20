import { $state } from '@re-runes/react';

const wait = (ms: number) => new Promise<number>((resolve) => setTimeout(() => resolve(ms), ms));

export const config = $state({ ready: false, data: 0 });

config.data = await wait(1);
await wait(2);

for await (const value of [wait(3), wait(4)]) config.data += value;

outer: for await (const value of [wait(5)]) {
  if (value > 1) continue outer;
  config.ready = true;
}

if (config.ready) for await (const value of [wait(6)]) config.data += value;

export async function reload() {
  for await (const value of [wait(7)]) config.data += value;
  config.data = await wait(8);
}

export const done = (await wait(9)) > 0;
