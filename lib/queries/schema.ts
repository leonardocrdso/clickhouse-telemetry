import { config } from "../../config.ts";
import { runQuery } from "../clickhouse/run-query.ts";

type TableDoc = {
  description: string;
  columns: Record<string, string>;
};

export const TABLE_DOCS: Record<string, TableDoc> = {
  metrics_daily: {
    description:
      "Daily metric totals per person (SummingMergeTree, BRT days). PREFER this table: always sum(value) with GROUP BY, rows are not merged yet. Fast for rankings, trends and per-person totals",
    columns: {
      day: "Date already in BRT (America/Sao_Paulo): never reconvert it",
      source: "Producer: 'claude-code' or 'lad-code'",
      metric_name:
        "Metric id, e.g. claude_code.active_time.total (seconds), claude_code.cost.usage (USD estimate), claude_code.token.usage, claude_code.session.count, claude_code.lines_of_code.count, claude_code.commit.count, claude_code.pull_request.count, lad_code.prompt.count, lad_code.ui.active_time (ms)",
      user_email:
        "Person identifier; the model sees an alias (u-xxxxxxxx) and may use it in SQL",
      model: "Model name; only filled for cost and token metrics, else empty",
      type: "Metric subtype: active_time = 'cli' (Claude working) or 'user' (person interacting); token.usage = input, output, cacheRead, cacheCreation",
      value: "Summed value for the day; unit depends on metric_name",
    },
  },
  metrics: {
    description:
      "Raw metric points (TTL 13 months). Use only for what metrics_daily lacks, such as the seat type. Filter by source, metric_name and a ts window",
    columns: {
      ts: "UTC instant: use toTimeZone(ts, 'America/Sao_Paulo') for BRT",
      source: "Producer: 'claude-code' or 'lad-code'",
      metric_name: "Metric id (same names as metrics_daily)",
      metric_value: "Value of the point; unit depends on metric_name",
      user_email: "Person identifier (alias for the model)",
      session_id: "Session the point belongs to",
      service_name: "Emitting service name",
      service_version: "Emitting service version",
      attributes:
        "Map of extra attributes. Useful key: 'anthropic.seat_type' (premium or standard). Never read keys workspace.host_paths or error",
      model: "Model name, when the metric has one",
      type: "Metric subtype (cli/user, input/output/cacheRead/cacheCreation)",
    },
  },
  events: {
    description:
      "Raw events (TTL 90 days), ORDER BY (source, event_name, user_email, ts). Always filter by source, event_name and a ts window",
    columns: {
      ts: "UTC instant: use toTimeZone(ts, 'America/Sao_Paulo') for BRT",
      source: "Producer: 'claude-code' or 'lad-code'",
      event_name: "Event type, e.g. user_prompt, tool_result, api_request",
      user_email: "Person identifier (alias for the model)",
      session_id: "Session id",
      prompt_id: "Prompt id; groups the events of one prompt",
      service_name: "Emitting service name",
      service_version: "Emitting service version",
      os_type: "Operating system of the client",
      terminal_type: "Terminal or host app of the client",
      attributes:
        "Map of event attributes. Never read keys workspace.host_paths or error (forbidden: privacy)",
      model: "Materialized from attributes: model used",
      tool_name: "Materialized from attributes: tool used",
      duration_ms: "Materialized from attributes: duration in milliseconds",
      cost_usd:
        "Materialized from attributes: estimated cost in USD at API list price, not the bill",
    },
  },
  spans: {
    description:
      "Trace spans (TTL 90 days). Filter by source, name and a started_at window",
    columns: {
      started_at:
        "UTC instant: use toTimeZone(started_at, 'America/Sao_Paulo')",
      source: "Producer: 'claude-code' or 'lad-code'",
      name: "Span name",
      user_email: "Person identifier (alias for the model)",
      trace_id: "Trace id",
      span_id: "Span id",
      parent_span_id: "Parent span id; empty for roots",
      duration_ms: "Duration in milliseconds",
      status_code: "OpenTelemetry status code (0 unset, 1 ok, 2 error)",
      session_id: "Session id",
      service_name: "Emitting service name",
      service_version: "Emitting service version",
      attributes:
        "Map of span attributes. Never read keys workspace.host_paths or error (forbidden: privacy)",
      tool_name: "Materialized from attributes: tool used",
    },
  },
  user_first_seen: {
    description:
      "First time each person appeared per source (aggregating table). Use it for the list of people and onboarding date: min(first_ts) GROUP BY user_email",
    columns: {
      source: "Producer: 'claude-code' or 'lad-code'",
      user_email: "Person identifier (alias for the model)",
      first_ts: "UTC instant of the first record: use toTimeZone for BRT",
    },
  },
};

export const RELATIONS = [
  {
    from: "events.user_email / spans.user_email / metrics.user_email",
    to: "metrics_daily.user_email / user_first_seen.user_email",
    how: "same key, no foreign keys: JOIN ... USING user_email, or filter with user_email IN (SELECT ...)",
  },
  {
    from: "events.session_id",
    to: "spans.session_id / metrics.session_id",
    how: "JOIN ... USING session_id to correlate one session across tables",
  },
  {
    from: "spans.trace_id / parent_span_id",
    to: "spans.span_id",
    how: "self JOIN on parent_span_id = span_id to walk a trace",
  },
  {
    from: "seat type",
    to: "metrics.attributes['anthropic.seat_type']",
    how: "SELECT user_email, argMax(attributes['anthropic.seat_type'], ts) AS seat_type FROM metrics WHERE source = 'claude-code' AND metric_name = 'claude_code.active_time.total' AND ts >= now() - INTERVAL 90 DAY GROUP BY user_email",
  },
] as const;

export const SQL_RULES = [
  "Prefer metrics_daily; use events/spans/metrics only for what it lacks",
  "metrics_daily is a SummingMergeTree: always sum(value) with GROUP BY, rows may not be merged yet",
  "metrics_daily.day is already a BRT day: do not reconvert it",
  "ts and started_at columns are UTC: convert with toTimeZone(ts, 'America/Sao_Paulo')",
  "On events/spans always filter by source, event_name (or name) and a time window on ts (or started_at); events and spans keep 90 days, metrics 13 months",
  "cost_usd and claude_code.cost.usage are an estimate at API list price, not the bill",
  "claude_code.active_time.total is in seconds (type cli = Claude working, user = person interacting); lad_code.ui.active_time is milliseconds of app open time: never sum it with claude_code active time",
  "Uses lad-code = lad_code.prompt.count > 0; uses claude-code = claude_code.active_time.total > 0",
  "claude_code.token.usage types: input, output, cacheRead, cacheCreation",
  "People appear as aliases (u-xxxxxxxx): use the alias as is in SQL, it is resolved before execution",
  "Never select workspace.host_paths or attributes['error']: the query is refused",
  "Use LIMIT and readable aliases; a single SELECT per call",
] as const;

type ColumnRow = { table: string; name: string; type: string };
type TableRow = { name: string; rows: number | null };

export type SchemaTable = {
  name: string;
  comment: string;
  rows: number | null;
  columns: { name: string; type: string; comment?: string }[];
};

const DOCUMENTED_TABLES = Object.keys(TABLE_DOCS);

export const describeSchema = async ({
  tables,
  signal,
}: {
  tables?: string[];
  signal?: AbortSignal;
} = {}) => {
  const only = tables?.length
    ? DOCUMENTED_TABLES.filter((name) => tables.includes(name))
    : DOCUMENTED_TABLES;
  const params = { db: config.clickhouse.database, only };

  const [tableResult, columnResult] = await Promise.all([
    runQuery<TableRow>({
      sql: `SELECT name, total_rows AS rows FROM system.tables
            WHERE database = {db:String} AND name IN {only:Array(String)} ORDER BY name`,
      params,
      signal,
    }),
    runQuery<ColumnRow>({
      sql: `SELECT table, name, type FROM system.columns
            WHERE database = {db:String} AND table IN {only:Array(String)} ORDER BY table, position`,
      params,
      signal,
    }),
  ]);

  const schema: SchemaTable[] = tableResult.rows.map((table) => {
    const docs = TABLE_DOCS[table.name]!;
    return {
      name: table.name,
      comment: docs.description,
      rows: table.rows,
      columns: columnResult.rows
        .filter((column) => column.table === table.name)
        .map(({ name, type }) => ({
          name,
          type,
          ...(docs.columns[name] ? { comment: docs.columns[name] } : {}),
        })),
    };
  });

  return {
    tables: schema,
    relations: RELATIONS,
    rules: SQL_RULES,
    stats: tableResult.stats,
  };
};
