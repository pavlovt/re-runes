// State for the findings of the ports of Umami, Chartbrew and Docmost (test/react/runes/ports.test.tsx).
import { $state } from '@re-runes/react';
import { bindResource, keyed, resource } from '@re-runes/react/reactivity';

const make = () => keyed((id: string) => resource(async () => `data of ${id}`));

/** The same kind of family, in the three ways that a component can reach it. */
export const plainFamily = make();
export const families = { user: make() };
const hidden = make();
export const familyOf = () => hidden;

/** Other places that a family is held in. */
export const places = {
  deep: { list: [make()] },
  frozen: Object.freeze({ user: make(), list: Object.freeze([make()]) }),
  getter: {
    get user() {
      return plainFamily;
    },
  },
};
export const beside = { user: make(), count: () => holder.count };
export const lateFamilies: Record<string, ReturnType<typeof make>> = {};
export const addLate = () => (lateFamilies.user = make());
export const allFamilies = () => ({ user: hidden });
export const createFamilies = () => ({ user: make() });

/** A family that is fresh for ever, so that a member that was loaded changes nothing when it is shown. */
export const fresh = { user: keyed((id: string) => resource(async () => id, { staleTime: Infinity })) };
export const picked = $state({ n: 0 });
export const freshOf = () => (picked.n >= 0 ? fresh.user : hidden);
export const counts = $state<Record<string, number>>({ a: 0, b: 0, c: 0 });
export const countOf = (key: string) => counts[key]!;

/** A resource whose source reads state that the file does not export, behind a selector. */
const asked = $state({ team: null as string | null });
const queries = resource(
  () => asked.team,
  async (team) => [`query of ${team}`],
  { initial: [] as string[], keepPrevious: true, staleTime: Infinity },
);
export const selectQueries = () => queries.current;
export const loadQueries = (team: string) => {
  asked.team = team;
  return queries.load();
};

/** A large list that is replaced, never changed, behind a selector. */
let rows = $state.raw<object[]>([]);
export const setRows = (next: object[]) => {
  rows = next;
};
export const selectRows = () => rows;

/** An object with large data in it, that is replaced and never changed. */
export interface Data {
  rows: object[];
  byId: Record<string, object>;
  user?: { count: number };
}
let data = $state.raw<Data>({ rows: [], byId: {} });
export const setData = (next: Data) => {
  data = next;
};
export const selectData = () => data;
/** The same in no state. */
export const plainData: Data = { rows: [], byId: {} };
export const selectPlainData = () => plainData;

/** Always a new list, of rows that stay. */
export const kept: object[] = [];
export const selectKept = () => [...kept];

export const holder = $state({ count: 0 });

/** A plain object behind a function, into which state is put later. */
export const config: { user: { count: number } | null } = { user: null };
export const configOf = () => config;

/** A client that keeps answers of its own, and hears of a write also while nothing shows the resource. */
export const client = { answer: 1, dropped: false };
const bound = bindResource({
  send: async (_call: string) => client.answer,
  follow(old) {
    if (client.dropped) old();
    client.dropped = false;
    return () => {};
  },
});
export const thing = bound<number>(() => '/thing', { staleTime: 60_000 });

/** One that says also when it is asked. */
export const teller = { answer: 1, sent: 0, droppedAt: 0 };
const told = bindResource({
  send: async (_call: string) => (teller.sent++, teller.answer),
  follow: () => () => {},
  isOld: (_call, at) => teller.droppedAt > at,
});
export const toldThing = told<number>(() => '/thing', { staleTime: 60_000 });

/** A client as an HTTP library makes it, a function with methods, and one that is an object. Both read state. */
export const session = $state({ token: 'x' });
const known = (_url: string) => session.token;
export const callable = Object.assign((url: string) => url, { known });
export const plainClient = { known };
/** The same with state of its own for each address. */
export const tokens: Record<string, string> = $state({ a: 'of a', b: 'of b', c: 'of c' });
const tokenOf = (url: string) => tokens[url]!;
export const callableTokens = Object.assign((url: string) => url, { known: tokenOf });
export const plainTokens = { known: tokenOf };
