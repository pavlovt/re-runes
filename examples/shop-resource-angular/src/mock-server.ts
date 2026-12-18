// A shop's server, kept in the page: it answers `fetch('/api/...')` after a short delay, so that the
// example needs no backend and both builds of it (resource and TanStack Query) talk to the same one.
//
// What the tests read: `window.requests` lists every request that was sent ("GET /api/products").
// What they use: `?fail=products` makes the first list of products fail, `?fail=place` the first order.

export {};

declare global {
  interface Window {
    requests: string[];
  }
}

const PRODUCTS = [
  { id: 'apple', name: 'Apple', price: 2 },
  { id: 'banana', name: 'Banana', price: 1 },
  { id: 'cherry', name: 'Cherry', price: 5 },
  { id: 'date', name: 'Date', price: 4 },
];
const USER = { id: 'ada', name: 'Ada' };
const DELAY = 150;

const orders = [
  { id: 'o1', total: 12, open: false },
  { id: 'o2', total: 7, open: true },
];
const failures = new Set((new URLSearchParams(location.search).get('fail') ?? '').split(',').filter(Boolean));
const fail = (name: string) => failures.delete(name);

window.requests = [];

function wait(signal: AbortSignal | null | undefined) {
  return new Promise<void>((resolve, reject) => {
    const aborted = () => new DOMException('The request was aborted', 'AbortError');
    if (signal?.aborted) return reject(aborted());
    const timer = setTimeout(resolve, DELAY);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(aborted());
    });
  });
}

function answer(method: string, url: URL, body: unknown): Response {
  const { pathname, searchParams } = url;
  if (method === 'GET' && pathname === '/api/products') {
    if (fail('products')) return Response.json({}, { status: 500 });
    return Response.json(PRODUCTS);
  }
  if (method === 'GET' && pathname.startsWith('/api/products/')) {
    const product = PRODUCTS.find((p) => p.id === pathname.slice('/api/products/'.length));
    return product ? Response.json(product) : Response.json({}, { status: 404 });
  }
  if (method === 'GET' && pathname === '/api/me') {
    return Response.json(sessionStorage.getItem('mock-user') ? USER : null);
  }
  if (method === 'POST' && pathname === '/api/session') {
    sessionStorage.setItem('mock-user', USER.id);
    return Response.json(USER);
  }
  if (method === 'DELETE' && pathname === '/api/session') {
    sessionStorage.removeItem('mock-user');
    return Response.json(null);
  }
  if (method === 'GET' && pathname === '/api/orders') {
    if (!sessionStorage.getItem('mock-user')) return Response.json({}, { status: 401 });
    return Response.json(searchParams.get('status') === 'open' ? orders.filter((o) => o.open) : orders);
  }
  if (method === 'POST' && pathname === '/api/orders') {
    if (fail('place')) return Response.json({}, { status: 500 });
    const { lines } = body as { lines: { productId: string; quantity: number }[] };
    const total = lines.reduce(
      (sum, line) => sum + (PRODUCTS.find((p) => p.id === line.productId)?.price ?? 0) * line.quantity,
      0,
    );
    const order = { id: `o${orders.length + 1}`, total, open: true };
    orders.push(order);
    return Response.json({ id: order.id });
  }
  return Response.json({}, { status: 404 });
}

const realFetch = window.fetch.bind(window);

window.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return realFetch(input, init);

  window.requests.push(`${request.method} ${url.pathname}`);
  const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null;
  await wait(init?.signal ?? (input instanceof Request ? input.signal : null));
  return answer(request.method, url, body);
};
