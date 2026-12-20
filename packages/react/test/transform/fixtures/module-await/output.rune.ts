import { proxy as $$proxy, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd, moduleWait as $$moduleWait, moduleResume as $$moduleResume } from "@re-runes/react/internal";
$$moduleStart();
const wait = (ms: number) => new Promise<number>(resolve => setTimeout(() => resolve(ms), ms));
export const config = $$proxy({
  ready: false,
  data: 0
});
config.data = $$moduleResume(await $$moduleWait(wait(1)));
$$moduleResume(await $$moduleWait(wait(2)));
try {
  for await (const value of $$moduleEnd([wait(3), wait(4)])) {
    $$moduleStart();
    try {
      config.data += value;
    } finally {
      $$moduleEnd();
    }
  }
} finally {
  $$moduleStart();
}
try {
  outer: for await (const value of $$moduleEnd([wait(5)])) {
    $$moduleStart();
    try {
      if (value > 1) continue outer;
      config.ready = true;
    } finally {
      $$moduleEnd();
    }
  }
} finally {
  $$moduleStart();
}
if (config.ready) try {
  for await (const value of $$moduleEnd([wait(6)])) {
    $$moduleStart();
    try {
      config.data += value;
    } finally {
      $$moduleEnd();
    }
  }
} finally {
  $$moduleStart();
}
export async function reload() {
  for await (const value of [wait(7)]) config.data += value;
  config.data = await wait(8);
}
export const done = $$moduleResume(await $$moduleWait(wait(9))) > 0;
$$moduleEnd();
