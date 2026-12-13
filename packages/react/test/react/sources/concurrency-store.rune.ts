import { count, extra } from '../fixtures/store';

export function readCount(): number {
  return count.get();
}

export function readExtra(): number {
  return extra.get();
}
