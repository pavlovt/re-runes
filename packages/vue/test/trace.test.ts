// `$inspect.trace()` in an effect.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { start, startList, store } from './sources/trace.rune';

describe('$inspect.trace', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const group = vi.spyOn(console, 'groupCollapsed').mockImplementation(() => {});
  let stop: () => void;
  beforeEach(() => {
    log.mockClear();
    group.mockClear();
  });
  afterEach(() => stop());

  it('logs the first run, and then what changed before each run', async () => {
    stop = start();
    await nextTick();
    expect(log).toHaveBeenCalledWith('counter: first run');
    // The label of the second is its file and line.
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^trace\.rune\.ts:\d+: first run$/));
    log.mockClear();

    store.n = 1;
    await nextTick();
    expect(group).toHaveBeenCalledWith('counter: ran again, because this changed');
    expect(log).toHaveBeenCalledWith('n', 1);
    log.mockClear();
    group.mockClear();

    store.n = 2;
    store.label = 'b';
    await nextTick();
    expect(group).toHaveBeenCalledWith('counter: ran again, because these 2 changed');
    expect(log).toHaveBeenCalledWith('n', 2);
    expect(log).toHaveBeenCalledWith('label', 'b');
  });

  it('names a change of an array once, by the array, not by its index and length', async () => {
    stop = startList();
    await nextTick();
    log.mockClear();
    group.mockClear();

    store.items.push('x');
    await nextTick();
    expect(group).toHaveBeenCalledWith('list: ran again, because this changed');
    expect(log).toHaveBeenCalledWith('array', ['x']);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
