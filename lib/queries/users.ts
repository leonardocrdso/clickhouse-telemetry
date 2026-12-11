import { config } from "../../config.ts";
import { runQuery, type QueryResult } from "../clickhouse/run-query.ts";
import {
  classifySeat,
  seatSavings,
  type SeatClass,
  type SeatType,
} from "../seats.ts";
import {
  ACTIVE_METRIC,
  METRICS,
  PROMPT_METRIC,
  SEAT_JOIN,
  SEAT_TYPE_SQL,
  USED_AI,
  seatSubquery,
} from "./catalog.ts";
import { buildWhere, type Filters } from "./filters.ts";

type PaidSeat = Exclude<SeatType, "unknown">;

export type UserSummary = {
  userEmail: string;
  seatType: SeatType;
  hours: number;
  costUsd: number;
  tokens: number;
  sessions: number;
  linesOfCode: number;
  commits: number;
  pullRequests: number;
  activeDays: number;
  lastActiveDay: string | null;
};

const LAST_ACTIVE_DAY_SQL = `nullIf(maxIf(day, ${USED_AI}), toDate(0))`;
const BRT_TIMESTAMP = (column: string) =>
  `toString(toTimeZone(${column}, '${config.clickhouse.timeZone}'))`;

export const seatTypes = async ({
  days = config.usage.seatLookbackDays,
  signal,
}: { days?: number; signal?: AbortSignal } = {}) => {
  const result = await runQuery<{ user_email: string; seat_type: PaidSeat }>({
    sql: seatSubquery(days),
    signal,
  });
  const seats = Object.fromEntries(
    result.rows.map((row) => [row.user_email, row.seat_type]),
  ) as Record<string, PaidSeat>;
  return { ...result, seats };
};

export const userSummaries = async (
  filters: Filters = {},
  signal?: AbortSignal,
) => {
  const { where, params } = buildWhere(filters);
  const sql = `
SELECT
  user_email AS userEmail,
  ${SEAT_TYPE_SQL} AS seatType,
  ${METRICS.active_hours.sql} AS hours,
  ${METRICS.cost_usd.sql} AS costUsd,
  ${METRICS.tokens.sql} AS tokens,
  ${METRICS.sessions.sql} AS sessions,
  ${METRICS.lines_of_code.sql} AS linesOfCode,
  ${METRICS.commits.sql} AS commits,
  ${METRICS.pull_requests.sql} AS pullRequests,
  ${METRICS.active_days.sql} AS activeDays,
  ${LAST_ACTIVE_DAY_SQL} AS lastActiveDay
FROM metrics_daily
${SEAT_JOIN}
${where}
GROUP BY userEmail, seatType
ORDER BY costUsd DESC, userEmail
LIMIT {limit:UInt16}`;
  return runQuery<UserSummary>({
    sql,
    params: { ...params, limit: config.queries.maxUsers },
    signal,
  });
};

type DailyHours = { day: string; hours: number };
type ModelCost = { model: string; costUsd: number };

export type UserProfile = {
  userEmail: string;
  days: number;
  seatType: SeatType;
  firstSeenAt: string | null;
  lastActiveAt: string | null;
  summary: UserSummary | null;
  hoursByDay: DailyHours[];
  costByModel: ModelCost[];
  sql: string;
};

const queryProfileParts = (
  userEmail: string,
  days: number,
  signal?: AbortSignal,
) => {
  const filters: Filters = { user: userEmail, days };
  const { where, params } = buildWhere(filters);
  const grouped = (select: string, group: string, order: string) =>
    runQuery({
      sql: `SELECT ${select} FROM metrics_daily ${where} GROUP BY ${group} ORDER BY ${order}`,
      params,
      signal,
    });
  return Promise.all([
    userSummaries(filters, signal),
    runQuery<{ seatType: PaidSeat }>({
      sql: `SELECT seat_type AS seatType FROM (${seatSubquery()}) WHERE user_email = {user:String}`,
      params: { user: userEmail },
      signal,
    }),
    runQuery<{ firstSeenAt: string | null }>({
      sql: `SELECT ${BRT_TIMESTAMP("min(first_ts)")} AS firstSeenAt FROM user_first_seen WHERE user_email = {user:String} HAVING count() > 0`,
      params: { user: userEmail },
      signal,
    }),
    runQuery<{ lastActiveAt: string | null }>({
      sql: `SELECT ${BRT_TIMESTAMP("max(ts)")} AS lastActiveAt FROM metrics WHERE source = 'claude-code' AND metric_name = '${ACTIVE_METRIC}' AND user_email = {user:String} AND ts >= now() - INTERVAL {lookback:UInt16} DAY HAVING count() > 0`,
      params: { user: userEmail, lookback: config.usage.maxWindowDays },
      signal,
    }),
    grouped(
      `day, ${METRICS.active_hours.sql} AS hours`,
      "day",
      "day",
    ) as Promise<QueryResult<DailyHours>>,
    (
      grouped(
        `model, ${METRICS.cost_usd.sql} AS costUsd`,
        "model",
        "costUsd DESC",
      ) as Promise<QueryResult<ModelCost>>
    ).then((result) => ({
      ...result,
      rows: result.rows.filter((row) => row.model !== ""),
    })),
  ]);
};

export const userProfile = async (
  userEmail: string,
  days: number = config.usage.defaultWindowDays,
  signal?: AbortSignal,
): Promise<UserProfile> => {
  const [summary, seat, first, last, hours, costs] = await queryProfileParts(
    userEmail,
    days,
    signal,
  );
  const queries = [summary, seat, first, last, hours, costs];
  return {
    userEmail,
    days,
    seatType: seat.rows[0]?.seatType ?? "unknown",
    firstSeenAt: first.rows[0]?.firstSeenAt ?? null,
    lastActiveAt: last.rows[0]?.lastActiveAt ?? null,
    summary: summary.rows[0] ?? null,
    hoursByDay: hours.rows,
    costByModel: costs.rows,
    sql: queries.map((query) => query.sql).join(";\n\n"),
  };
};

export type SeatReviewRow = {
  userEmail: string;
  seatType: SeatType;
  hours: number;
  costUsd: number;
  activeDays: number;
  lastActiveDay: string | null;
  class: SeatClass;
};

type KnownPerson = {
  userEmail: string;
  seatType: SeatType;
  lastActiveDay: string | null;
};

const queryKnownPeople = (signal?: AbortSignal) =>
  runQuery<KnownPerson>({
    sql: `
SELECT
  user_email AS userEmail,
  ${SEAT_TYPE_SQL} AS seatType,
  nullIf(lastDay, toDate(0)) AS lastActiveDay
FROM (SELECT user_email FROM user_first_seen GROUP BY user_email) AS people
LEFT JOIN (
  SELECT user_email, maxIf(day, ${USED_AI}) AS lastDay
  FROM metrics_daily
  WHERE metric_name IN ('${ACTIVE_METRIC}', '${PROMPT_METRIC}')
  GROUP BY user_email
) AS activity USING (user_email)
${SEAT_JOIN}`,
    signal,
  });

const toReviewRow = (
  person: KnownPerson,
  summary: UserSummary | undefined,
  days: number,
): SeatReviewRow => {
  const hours = summary?.hours ?? 0;
  const costUsd = summary?.costUsd ?? 0;
  const activeDays = summary?.activeDays ?? 0;
  const { seatType } = person;
  return {
    userEmail: person.userEmail,
    seatType,
    hours,
    costUsd,
    activeDays,
    lastActiveDay: summary?.lastActiveDay ?? person.lastActiveDay,
    class: classifySeat({
      hours,
      costUsd,
      seatType,
      days,
      usedAi: activeDays > 0,
    }),
  };
};

export const seatReview = async (
  { days = config.usage.defaultWindowDays }: { days?: number } = {},
  signal?: AbortSignal,
) => {
  const [summaries, people] = await Promise.all([
    userSummaries({ days }, signal),
    queryKnownPeople(signal),
  ]);
  const summaryByEmail = new Map(
    summaries.rows.map((row) => [row.userEmail, row]),
  );
  const known = new Map(
    people.rows.map((person) => [person.userEmail, person]),
  );
  for (const summary of summaries.rows) {
    if (!known.has(summary.userEmail)) known.set(summary.userEmail, summary);
  }
  const rows = [...known.values()]
    .map((person) =>
      toReviewRow(person, summaryByEmail.get(person.userEmail), days),
    )
    .sort(
      (a, b) => b.costUsd - a.costUsd || a.userEmail.localeCompare(b.userEmail),
    );
  return {
    days,
    rows,
    savings: seatSavings(rows),
    stats: summaries.stats,
    sql: [summaries.sql, people.sql].join(";\n\n"),
  };
};
