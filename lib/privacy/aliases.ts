import { createHmac } from "node:crypto";
import { getEnv } from "../env.ts";
import { runQuery } from "../clickhouse/run-query.ts";

const ALIAS_PREFIX = "u-";
const ALIAS_HEX_LENGTH = 8;
const PEOPLE_TTL_MS = 10 * 60 * 1000;

export type Person = { alias: string; email: string };

export type People = {
  emailOf: (alias: string) => string | undefined;
  all: Person[];
};

export const aliasFor = (
  email: string,
  secret: string = getEnv().PSEUDONYM_SECRET,
): string =>
  ALIAS_PREFIX +
  createHmac("sha256", secret)
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, ALIAS_HEX_LENGTH);

export const buildPeople = (
  emails: string[],
  aliasOf: (email: string) => string = aliasFor,
): People => {
  const byAlias = new Map<string, string>();
  for (const email of new Set(emails.map((e) => e.trim().toLowerCase()))) {
    const alias = aliasOf(email);
    const existing = byAlias.get(alias);
    if (existing) {
      throw new Error(
        `Alias collision: ${alias} maps to more than one person; change PSEUDONYM_SECRET`,
      );
    }
    byAlias.set(alias, email);
  }
  return {
    emailOf: (alias) => byAlias.get(alias),
    all: [...byAlias].map(([alias, email]) => ({ alias, email })),
  };
};

type CachedPeople = { people: People; loadedAt: number };

// ponytail: cache em memória do processo, invalidar por evento se a lista mudar muito
let cached: CachedPeople | undefined;

export const loadPeople = async (
  signal?: AbortSignal,
  now: () => number = Date.now,
): Promise<People> => {
  if (cached && now() - cached.loadedAt < PEOPLE_TTL_MS) return cached.people;
  const { rows } = await runQuery<{ email: string }>({
    sql: `SELECT DISTINCT lower(user_email) AS email FROM user_first_seen
          WHERE user_email != '' ORDER BY email`,
    signal,
  });
  const people = buildPeople(rows.map((row) => row.email));
  cached = { people, loadedAt: now() };
  return people;
};
