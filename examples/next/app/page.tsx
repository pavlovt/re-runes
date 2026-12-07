// A Server Component that reads shared state.
import { CartButton } from '@/components/CartButton';
import { CartTotal } from '@/components/CartTotal';
import { Counter } from '@/components/Counter';
import { Label } from '@/components/Label';
import { LineCheck } from '@/components/LineCheck';
import { Steps } from '@/components/Steps';
import { TodoList } from '@/components/TodoList';
import { totals } from '@/stores';

export default function Page() {
  return (
    <main>
      <h1>re-runes with Next.js</h1>
      <p data-testid="server">The server sees {totals.count} items</p>
      <Counter />
      <Steps />
      <CartButton />
      <CartTotal />
      <TodoList />
      <Label />
      <LineCheck />
    </main>
  );
}
