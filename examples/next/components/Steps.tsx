'use client';

import { useSteps } from './use-steps';

export function Steps() {
  const walk = useSteps();
  return <button onClick={walk.step}>Walked {walk.steps} steps</button>;
}
