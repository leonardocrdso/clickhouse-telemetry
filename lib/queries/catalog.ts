import { config } from "../../config.ts";

export const ACTIVE_METRIC = "claude_code.active_time.total";
export const PROMPT_METRIC = "lad_code.prompt.count";
export const USED_AI = `metric_name IN ('${ACTIVE_METRIC}', '${PROMPT_METRIC}') AND value > 0`;
export const BRT_TODAY = `toDate(now(), '${config.clickhouse.timeZone}')`;

const sumOf = (metricName: string) =>
  `sumIf(value, metric_name = '${metricName}')`;

export const METRICS = {
  active_hours: {
    label: "Active hours",
    sql: `round(${sumOf(ACTIVE_METRIC)} / 3600, 1)`,
  },
  cost_usd: {
    label: "Estimated cost (US$)",
    sql: `round(${sumOf("claude_code.cost.usage")}, 2)`,
  },
  tokens: { label: "Tokens", sql: sumOf("claude_code.token.usage") },
  sessions: { label: "Sessions", sql: sumOf("claude_code.session.count") },
  lines_of_code: {
    label: "Lines of code",
    sql: sumOf("claude_code.lines_of_code.count"),
  },
  commits: { label: "Commits", sql: sumOf("claude_code.commit.count") },
  pull_requests: {
    label: "Pull requests",
    sql: sumOf("claude_code.pull_request.count"),
  },
  active_days: {
    label: "Active days",
    sql: `uniqExactIf(day, ${USED_AI})`,
  },
  users: { label: "People", sql: `uniqExactIf(user_email, ${USED_AI})` },
} as const;

export const seatSubquery = (
  lookbackDays: number = config.usage.seatLookbackDays,
) => `
SELECT
  user_email,
  argMaxIf(attributes['anthropic.seat_type'], ts, attributes['anthropic.seat_type'] != '') AS seat_type
FROM metrics
WHERE source = 'claude-code'
  AND metric_name = '${ACTIVE_METRIC}'
  AND ts >= now() - INTERVAL ${Math.trunc(lookbackDays)} DAY
GROUP BY user_email
HAVING seat_type IN ('premium', 'standard')`;

export const SEAT_JOIN = `LEFT JOIN (${seatSubquery()}) AS seats USING (user_email)`;
export const SEAT_TYPE_SQL = `if(seats.seat_type = '', 'unknown', seats.seat_type)`;

export const DIMENSIONS = {
  user: { label: "Person", sql: "user_email", join: "" },
  model: { label: "Model", sql: "model", join: "" },
  source: { label: "Source", sql: "source", join: "" },
  seat_type: { label: "Seat type", sql: SEAT_TYPE_SQL, join: SEAT_JOIN },
} as const;

export type Metric = keyof typeof METRICS;
export type Dimension = keyof typeof DIMENSIONS;

export const metricKeys = Object.keys(METRICS) as [Metric, ...Metric[]];
export const dimensionKeys = Object.keys(DIMENSIONS) as [
  Dimension,
  ...Dimension[],
];
