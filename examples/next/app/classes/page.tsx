// A Server Component that reads an instance of a class.
import { ClassTodos, Draft } from '@/components/ClassTodos';
import { todoList } from '@/stores/todo-classes.rune';

export default function Page() {
  return (
    <main>
      <h1>Classes</h1>
      <p data-testid="server">The server sees {todoList.remaining} open</p>
      <ClassTodos />
      <Draft />
    </main>
  );
}
