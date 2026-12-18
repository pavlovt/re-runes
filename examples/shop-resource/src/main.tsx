// The server comes first: the shop asks it as soon as it is made.
import './mock-server';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
