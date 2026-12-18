import { Shop } from './shop.rune';

// Made at module level, so the resources in it are never stopped: they follow their sources for as long
// as the page lives (see "Lifetime and the frameworks" in docs/resource.md). Make a Shop in a component if that matters.
export const shop = new Shop();

// The catalog and the order history are resources: they fetch when a component reads them.
if (typeof window !== 'undefined') {
  void shop.session.refresh();
}
