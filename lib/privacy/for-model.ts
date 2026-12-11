import { config } from "../../config.ts";
import { aliasFor, type People } from "./aliases.ts";

const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const USER_PATH_PATTERN =
  /[A-Za-z]:\\Users\\[^\\/\s"']+(?:[\\/][^\s"']*)?|\/(?:home|Users)\/[^/\s"']+(?:\/[^\s"']*)?/g;
const ALIAS_PATTERN = /\bu-[0-9a-f]{8}\b/g;
const BLOCKED_SQL_PATTERN = /host_paths|\[\s*'error'\s*\]/i;

const blockedKeys = new Set<string>(config.privacy.blockedKeys);

const sanitizeString = (text: string): string =>
  text
    .replace(EMAIL_PATTERN, (email) => aliasFor(email))
    .replace(USER_PATH_PATTERN, "<path>");

// ponytail: filtro por regex no resultado; usuário ClickHouse só com views se precisar de garantia forte
export const forModel = <T>(value: T): T => sanitizeValue(value) as T;

const sanitizeValue = (value: unknown): unknown => {
  if (typeof value === "string") return sanitizeString(value);
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object") return sanitizeObject(value);
  return value;
};

const sanitizeObject = (value: object): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !blockedKeys.has(key))
      .map(([key, item]) => [sanitizeString(key), sanitizeValue(item)]),
  );

export const aliasesToEmails = (sql: string, people: People): string =>
  sql.replace(ALIAS_PATTERN, (alias) => {
    const email = people.emailOf(alias);
    if (!email) throw new Error(`pessoa não encontrada: ${alias}`);
    return email;
  });

export const blockedField = (sql: string): boolean =>
  BLOCKED_SQL_PATTERN.test(sql);

export type TabularResult = { columns: string[]; rows: unknown[][] };

export const forModelTable = ({
  columns,
  rows,
}: TabularResult): TabularResult => {
  const kept = columns
    .map((name, index) => ({ name, index }))
    .filter(({ name }) => !blockedKeys.has(name));
  return {
    columns: kept.map(({ name }) => sanitizeString(name)),
    rows: rows.map((row) => kept.map(({ index }) => sanitizeValue(row[index]))),
  };
};
