import { memo } from 'react';
import { toggleTheme, useBasket, useCounter, useSettings } from './context-store.rune';

export function Total() {
  const basket = useBasket();
  return <p data-testid="total">{basket.count}</p>;
}

export function List() {
  const basket = useBasket();
  return <p data-testid="list">{basket.items.join(',')}</p>;
}

export const Add = memo(function Add({ item }: { item: string }) {
  const basket = useBasket();
  return <button onClick={() => basket.add(item)}>add {item}</button>;
});

export function Count() {
  const counter = useCounter();
  return <button onClick={() => counter.add()}>count {counter.count}</button>;
}

export function Theme() {
  const settings = useSettings();
  return <button onClick={() => toggleTheme(settings)}>{settings.theme}</button>;
}
