'use client';

import { useRuneScope, useModuleFunction, useModuleRune, withRunes as $$withRunes } from "@re-runes/react/internal";
import * as React from 'react';
import { createContext, useContext, useState } from 'react';
import * as hooks from './hooks';
import { add, cart, total } from './cart.rune';
import styles from './button.module.css';
import { Icon } from './icon';
import type { Item } from './types';
const useCartButton$ = CartButton$;
export const CartButton = $$withRunes(function CartButton($$arg0: {
  item: Item;
  size?: string;
}) {
  return useCartButton$($$arg0);
});
const LABEL = 'Add';
const Theme = createContext('light');
const format = (n: number) => `${n}`;
let clicks = 0;
export const countClick = () => void clicks++;

// The button of the cart.
function CartButton$({
  item,
  size = LABEL
}: {
  item: Item;
  size?: string;
}) {
  const $$scope = useRuneScope();
  const _add = useModuleFunction($$scope, add);
  const _cart = useModuleRune($$scope, cart, ["items", "updated"]);
  const _total = useModuleFunction($$scope, total);
  const _styles = useModuleRune($$scope, styles, ["button"]);
  const _Theme = useModuleRune($$scope, Theme);
  const theme = useContext(_Theme.get());
  const [open] = useState(false);
  const [ref] = React.useState(null);
  hooks.useTracking('cart');
  return <button className={_styles.get().button} data-theme={theme} data-open={open} ref={ref} onClick={() => {
    _cart.get().items.push(item);
    _add.get()(item);
    countClick();
  }}>
      <Icon name="cart" />
      {LABEL} {size} {format(_cart.get().items.length)} {_total.get()()} {clicks} {new Date(_cart.get().updated).getTime()}
    </button>;
}
export function Untouched({
  item
}: {
  item: Item;
}) {
  return <p>{format(item.price)}</p>;
}
