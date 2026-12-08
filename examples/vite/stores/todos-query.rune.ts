// A query shared by components without a hook: its key follows shared state.
import { $state } from '@re-runes/react';
import { createQuery } from '@re-runes/react/query';
import { todosQuery } from './api';

export const filter = $state({ status: 'all' as 'all' | 'open' });

export const todos = createQuery(() => todosQuery(filter.status));
