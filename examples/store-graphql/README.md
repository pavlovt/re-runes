# A store on a GraphQL back end

The shop of [Hino](https://github.com/pavlovt/hino)'s example store, without its admin, in React 19 with Vite, React Compiler and `@re-runes/react`: the catalogue with its filters and pages, the search with suggestions, a product whose stock changes while it is open, the cart, the checkout with a faked payment, accounts and orders. All data comes from one GraphQL endpoint. It is a trial: it was made to find out how well [`resource`](../../docs/resource.md) works with GraphQL (M61 of the [roadmap](../../ROADMAP.md)).

- A query is a `resource`, with the variables as its source.
- A mutation is an async function in [`src/store/actions.ts`](src/store/actions.ts), which says what it made old. What becomes old together is a group in [`src/store/groups.ts`](src/store/groups.ts), which each resource names.
- The subscription feeds `update()` of the product's resource.
- The client is `createGraphqlClient` of `hinojs/client`, with GraphQL's own text typed by [gql.tada](https://gql-tada.0no.co). There is no second cache.

The app fetches in the browser. Rendering it on a server was not tried.

## What to do first

The back end is `store-api` of Hino. It is not published, so the example reads it from a clone of Hino. The folder `hino` stands beside this repository:

```text
work/
  hino/integrations/store-api
  re-runes/examples/store-graphql
```

One level higher, beside the folder that holds this repository, is found too. For any other place, set `HINO_DIR` to the folder of the clone.

You need Node 22.17 or newer, and pnpm for Hino. In `hino/integrations`:

```powershell
pnpm install
pnpm --filter store-api build
```

Then, in the root of re-runes, `npm ci` and `npm run build`, and in this folder `npm install`.

## Run it

In two terminals:

```powershell
npm run api    # the API on port 4610, with a database of its own in .data
npm run dev    # the shop on http://localhost:3610
```

Vite passes `/api` on to the API, so the browser knows one origin and its cookies work. For a production build, `npm run build` and then `npm run preview` in the place of `npm run dev`.

The first start fills the database with made-up rows. The log says which accounts there are and their password, which is public. Delete `.data` to start over. A sign-in ends with the API, unless you set `BETTER_AUTH_SECRET` yourself. To reach the shop at another address, set `APP_URL` for the API and `STORE_API` for Vite.

## Test it

```powershell
npm run typecheck               # tsc, then the text of the queries against the schema
npx playwright install chromium # once
npx playwright test             # the dev server and a production build
npm test                        # builds and installs the packages of re-runes first
```

Stop your own `npm run dev` or `npm run preview` first: Vite runs one of each for a project. Each run starts an API with a new database for each of the two, in `test-results`. `BROWSER_CHANNEL=msedge` takes an installed browser.

CI does not run this example, because it needs the clone of Hino.

- `tests/store.spec.ts` is the shop part of Hino's `integrations/e2e/store.spec.ts`. The steps of the purchase, the failed payment and the voucher are unchanged. Three things differ. The admin has no page here, so the test sends `changeStock` itself, and expects the open page to show it without a reload. The test without JavaScript became one with it. The test that a customer may not open the admin is left out.
- `tests/resources.spec.ts` is new: which requests a page makes, the pages of a list, an answer that failed in part or whole, fields that follow the address, and that nothing of one visitor is left for the next, not even by an answer that comes late.

## Where to look

| File | What it has |
| --- | --- |
| `src/store/shop.rune.ts` | the root of the state, and why four resources are its own fields |
| `src/store/catalogue.rune.ts` | lists by cursor and filter, with the address in the source; the suggestions |
| `src/store/product.rune.ts` | a product, its reviews, and the subscription |
| `src/store/orders.rune.ts` | the orders and one order |
| `src/store/actions.ts` | every mutation |
| `src/store/groups.ts` | what a mutation makes old, and what belongs to one visitor |
| `src/store/router.rune.ts` | the address as state; the example has no router library |
| `src/graphql/operations/` | the GraphQL text |

## What comes from Hino

From `integrations/store`, a SvelteKit app written in BraceML: `src/graphql/schema.graphql`, `graphql-env.d.ts` and the styles as they are; the operations, the filters and the formats with changes; the markup of the pages, written again as JSX. When the schema of `store-api` changes, copy `schema.graphql` again and run `npm run generate:graphql`.

The operations differ in one point. The mutations of the cart and of an order ask for the same fields as the query, so that `set()` can take their answer.
