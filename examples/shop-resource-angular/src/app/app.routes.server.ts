import { RenderMode, ServerRoute } from '@angular/ssr';

// The shop is made once for the page, in the browser (the cart is in `localStorage`, and the
// requests go to the server of the page), so the server sends the page and the browser renders it.
// Module state is shared by every request on a server: see docs/server-components.md.
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Client,
  },
];
