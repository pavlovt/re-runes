import { CartSummary } from './components/CartSummary';
import { CheckoutForm } from './components/CheckoutForm';
import { Failures } from './components/Failures';
import { Header } from './components/Header';
import { OrderHistory } from './components/OrderHistory';
import { ProductDetails } from './components/ProductDetails';
import { ProductList } from './components/ProductList';
import { shop } from './shop/instance.rune';

export function App() {
  return (
    <>
      <Header />
      <Failures />
      <main>{shop.catalog.selected ? <ProductDetails /> : <ProductList />}</main>
      <CartSummary />
      <CheckoutForm />
      <OrderHistory />
    </>
  );
}
