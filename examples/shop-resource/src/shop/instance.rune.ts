import { Shop } from './shop.rune';

export const shop = new Shop();

// The catalog and the order history are resources: they fetch when a component reads them.
if (typeof window !== 'undefined') {
  void shop.session.refresh();
}
