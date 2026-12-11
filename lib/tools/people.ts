import { loadPeople, type People } from "../privacy/aliases.ts";
import type { Filters } from "../queries/filters.ts";

export type PeopleLoader = (signal?: AbortSignal) => Promise<People>;

export const defaultPeopleLoader: PeopleLoader = (signal) => loadPeople(signal);

export const emailOfAlias = (alias: string, people: People): string => {
  const email = people.emailOf(alias);
  if (!email) throw new Error(`pessoa não encontrada: ${alias}`);
  return email;
};

export const resolveUserFilter = async (
  filters: Filters | undefined,
  loadPeopleFn: PeopleLoader,
  signal?: AbortSignal,
): Promise<Filters | undefined> => {
  if (!filters?.user) return filters;
  const people = await loadPeopleFn(signal);
  return { ...filters, user: emailOfAlias(filters.user, people) };
};
