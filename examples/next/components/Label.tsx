'use client';

import { label } from '@/stores/label';

export function Label() {
  return (
    <button data-testid="label" onClick={() => (label.text += '!')}>
      {label.text}
    </button>
  );
}
