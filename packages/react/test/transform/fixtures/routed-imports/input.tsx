'use client';

import * as React from 'react';
import { createContext, useContext, useState } from 'react';
import * as hooks from './hooks';
import { add, cart, total } from './cart.rune';
import styles from './button.module.css';
import { Icon } from './icon';
import type { Item } from './types';

const LABEL = 'Add';
const Theme = createContext('light');
const format = (n: number) => `${n}`;
let clicks = 0;
export const countClick = () => void clicks++;

// The button of the cart.
export function CartButton({ item, size = LABEL }: { item: Item; size?: string }) {
  const theme = useContext(Theme);
  const [open] = useState(false);
  const [ref] = React.useState(null);
  hooks.useTracking('cart');

  return (
    <button
      className={styles.button}
      data-theme={theme}
      data-open={open}
      ref={ref}
      onClick={() => {
        cart.items.push(item);
        add(item);
        countClick();
      }}
    >
      <Icon name="cart" />
      {LABEL} {size} {format(cart.items.length)} {total()} {clicks} {new Date(cart.updated).getTime()}
    </button>
  );
}

export function Untouched({ item }: { item: Item }) {
  return <p>{format(item.price)}</p>;
}
