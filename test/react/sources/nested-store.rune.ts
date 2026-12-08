import { $state } from '@re-runes/react';

const first = $state({ n: 1 });
const second = $state({ n: 2 });
export const lists = [first, second];

const mode = $state({ dark: false });
export const settings = {
  theme: {
    get dark() {
      return mode.dark;
    },
  },
  name: 'site',
};

export const toggle = () => void (mode.dark = !mode.dark);
export const bump = () => void first.n++;
