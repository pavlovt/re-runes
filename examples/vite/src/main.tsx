import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Browser } from '@/components/Browser';
import { CartButton } from '@/components/CartButton';
import { CartTotal } from '@/components/CartTotal';
import { ClassTodos, Draft } from '@/components/ClassTodos';
import { Counter } from '@/components/Counter';
import { Effects } from '@/components/Effects';
import { Filters } from '@/components/Filters';
import { Label } from '@/components/Label';
import { LineCheck } from '@/components/LineCheck';
import { Note } from '@/components/Note';
import { Prefs } from '@/components/Prefs';
import { Query } from '@/components/Query';
import { QueryHooks } from '@/components/QueryHooks';
import { Resource } from '@/components/Resource';
import { Steps } from '@/components/Steps';
import { TodoList } from '@/components/TodoList';

// A page per path, without a router.
const pages: Record<string, ReactNode> = {
  '/': (
    <>
      <h1>re-runes with Vite</h1>
      <Counter />
      <Steps />
      <CartButton />
      <CartTotal />
      <TodoList />
      <Label />
      <LineCheck />
    </>
  ),
  '/effects': (
    <>
      <h1>Effects</h1>
      <Effects />
      <CartButton />
    </>
  ),
  '/classes': (
    <>
      <h1>Classes</h1>
      <ClassTodos />
      <Draft />
    </>
  ),
  '/browser': (
    <>
      <h1>Browser</h1>
      <Browser />
    </>
  ),
  '/persisted': (
    <>
      <h1>Persisted</h1>
      <Prefs />
    </>
  ),
  '/entry': (
    <>
      <h1>Entry</h1>
      <Note />
    </>
  ),
  '/search': (
    <>
      <h1>Search</h1>
      <Filters />
    </>
  ),
  '/query': (
    <>
      <h1>TanStack Query</h1>
      <Query />
    </>
  ),
  '/resource': (
    <>
      <h1>resource</h1>
      <Resource />
    </>
  ),
  '/query-hooks': (
    <>
      <h1>TanStack Query's hooks</h1>
      <QueryHooks />
    </>
  ),
};

createRoot(document.getElementById('root')!).render(
  <>
    <nav>
      <a href="/">Home</a> <a href="/effects">Effects</a> <a href="/classes">Classes</a> <a href="/query">TanStack Query</a>{' '}
      <a href="/query-hooks">Query hooks</a> <a href="/resource">resource</a>{' '}
      <a href="/browser">Browser</a> <a href="/persisted">Persisted</a> <a href="/search">Search</a> <a href="/entry">Entry</a>
    </nav>
    <main>{pages[location.pathname]}</main>
  </>,
);
