// State for the findings of the ports of Umami, Chartbrew and Docmost (test/react/runes/ports.test.tsx).
import { $state } from '@re-runes/react';
import { bindResource, keyed, resource } from '@re-runes/react/reactivity';

const make = () => keyed((id: string) => resource(async () => `data of ${id}`));

/** The same kind of family, in the three ways that a component can reach it. */
export const plainFamily = make();
export const families = { user: make() };
const hidden = make();
export const familyOf = () => hidden;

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

export const holder = $state({ count: 0 });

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
