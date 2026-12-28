// Every mutation: it sends, writes the answer where a query asks for the same fields, and names the resources that it
// made old. Nothing checks that a list is complete: what is forgotten shows an old answer, and no error.
import type { VariablesOf } from 'gql.tada';
import { flushSync } from 'react-dom';
import { gql, refused, refusedBy, type Refusal } from '../graphql/client';
import { SignIn, SignOut, SignUp } from '../graphql/operations/account';
import { AddToCart, ApplyVoucher, ChangeCart, type CartAnswer } from '../graphql/operations/cart';
import { AddReview } from '../graphql/operations/catalogue';
import { CancelOrder, Checkout, PayOrder, type Order } from '../graphql/operations/orders';
import { shop } from './instance.rune';
import type { LayoutAnswer } from './session.rune';

const { catalogue, home, orders, product, router, session } = shop;

export const signInFirst = (path: string) => `/sign-in?next=${encodeURIComponent(path)}`;

/** The cart is in three answers: the cart's page, the header and the checkout. */
function cartIs(cart: CartAnswer | null) {
  shop.cart.set({ cart });
  session.change({ cart });
  // Its fields are others, so it cannot be written. Not `invalidate()`: the old lines would show for a moment.
  shop.checkout.clear();
}

/** The stock, the rating or `viewerCanReview` of a product is another: they are in the cards of every list. */
function productsChanged() {
  void home.invalidate();
  void catalogue.list.invalidate();
  void product.details.invalidate();
}

/** Somebody else is at the shop now. */
function visitorIs(viewer: LayoutAnswer['viewer'], cart: LayoutAnswer['cart']) {
  shop.forget();
  session.change({ viewer, cart });
}

/** The session has ended since the page was opened: to the sign-in, and from there back. Any other error is thrown. */
function signInAgain(thrown: unknown, path: string): void {
  if (refused(thrown)?.status !== 401) throw thrown;
  leaveFor(signInFirst(path));
  visitorIs(null, null);
}

/**
 * Goes to another page and renders it now. What is dropped after it has no reader then: `clear()` and `invalidate()` ask
 * at once for what is still on the screen, and the page that is being left would send a request that nobody reads.
 */
const leaveFor = (path: string) => flushSync(() => router.go(path));

/** What was refused may be so because the page is old: `gql.send(...).catch(askAgain(shop.cart))`. */
const askAgain =
  (resource: { invalidate(): Promise<void> }) =>
  (thrown: unknown): never => {
    void resource.invalidate();
    throw thrown;
  };

export async function addToCart(variables: VariablesOf<typeof AddToCart>) {
  cartIs((await gql.send(AddToCart, variables).catch(askAgain(product.details))).addToCart);
}

export async function changeCart(changes: VariablesOf<typeof ChangeCart>['changes']) {
  cartIs((await gql.send(ChangeCart, { changes }).catch(askAgain(shop.cart))).changeCart);
}

export async function applyVoucher(code: string) {
  cartIs((await gql.send(ApplyVoucher, { code }).catch(askAgain(shop.cart))).applyVoucher);
}

/** Orders the cart and goes to the order. A refusal is returned, not thrown: see below. */
export async function placeOrder(input: VariablesOf<typeof Checkout>['input']): Promise<Refusal | undefined> {
  // `payment` can fail while `order` is there, and then the order is placed. So the errors are looked at only without one.
  const { data, errors } = await gql.send(Checkout, { input }, { partial: true });
  const placed = data?.checkout;
  if (!placed) {
    const refusal = refusedBy(errors);
    if (!refusal) throw new Error('The order could not be placed');
    if (refusal.status === 401) {
      leaveFor(signInFirst('/checkout'));
      visitorIs(null, null);
      return undefined;
    }
    // The cart may be another one by now: a price, or the stock.
    void shop.checkout.invalidate();
    return refusal;
  }
  leaveFor(`/account/orders/${placed.order.id}${placed.payment ? '' : '?payment=failed'}`);
  cartIs(null);
  shop.account.clear();
  orders.list.clear();
  productsChanged();
  return undefined;
}

/** Writes the answer of a mutation, if its order is still the one on the page: `set()` writes for the address of now. */
function orderIs(order: Order | null) {
  if (order && router.match('/account/orders/') === order.id) orders.one.set({ viewer: { order } });
  else void orders.one.invalidate();
  void orders.list.invalidate();
  productsChanged();
}

export async function payOrder(variables: VariablesOf<typeof PayOrder>) {
  try {
    orderIs((await gql.send(PayOrder, variables)).payOrder);
  } catch (thrown) {
    signInAgain(thrown, `/account/orders/${variables.id}`);
  }
}

export async function cancelOrder(id: string) {
  try {
    orderIs((await gql.send(CancelOrder, { id })).cancelOrder);
  } catch (thrown) {
    signInAgain(thrown, `/account/orders/${id}`);
  }
}

export async function addReview(slug: string, input: VariablesOf<typeof AddReview>['input']) {
  try {
    // The answer has the new average, but not the reviews that the page lists. So it is not written, and all is asked again.
    await gql.send(AddReview, { input });
    void product.reviews.invalidate();
    productsChanged();
  } catch (thrown) {
    signInAgain(thrown, `/products/${slug}`);
  }
}

export async function signIn(variables: VariablesOf<typeof SignIn>, next: string) {
  const { signIn } = await gql.send(SignIn, variables);
  // Before the next page, which may be one that a guest was sent away from.
  if (signIn) visitorIs(signIn.viewer, signIn.cart);
  router.go(next);
}

export async function signUp(input: VariablesOf<typeof SignUp>['input'], next: string) {
  const { signUp } = await gql.send(SignUp, { input });
  if (signUp) visitorIs(signUp.viewer, signUp.cart);
  router.go(next);
}

export async function signOut() {
  await gql.send(SignOut);
  leaveFor('/');
  visitorIs(null, null);
}
