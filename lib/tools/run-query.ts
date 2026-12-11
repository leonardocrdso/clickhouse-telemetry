import { tool, type JSONValue, type Tool } from "ai";
import { z } from "zod";
import { config } from "../../config.ts";
import {
  aliasesToEmails,
  blockedField,
  forModel,
  forModelTable,
} from "../privacy/for-model.ts";
import { filtersSchema } from "../queries/filters.ts";
import { describeSchema } from "../queries/schema.ts";
import { defaultPeopleLoader, type PeopleLoader } from "./people.ts";

type SqlState = { failures: number };

// The model wrote the SQL, so it knows what each column means: it picks the chart.
// Presentation hints never fail the call: an invalid value falls back (.catch) instead of
// turning a good query into a validation error on screen.
export const SQL_CHART_TYPES = [
  "bar",
  "horizontal-bar",
  "stacked-bar",
  "line",
  "area",
  "stacked-area",
  "combo",
  "pie",
  "treemap",
  "scatter",
  "bubble",
  "heatmap",
  "radar",
  "kpi",
  "table",
] as const;

// what a click on an item means, so the UI can open the matching people without asking the LLM
export const DRILLDOWN_BY = [
  "user",
  "model",
  "source",
  "seat_type",
  "day",
  "none",
] as const;

export const sqlChartSchema = z
  .object({
    type: z
      .enum(SQL_CHART_TYPES)
      .catch("table")
      .describe(
        [
          "bar/horizontal-bar: ranking (horizontal for long names)",
          "stacked-bar: parts of a total per category (needs series)",
          "line/area: evolution over time; stacked-area: composition over time (needs series)",
          "combo: two measures on different scales over the same x (e.g. active hours and estimated cost per day): first y = bars on the left axis, the others = lines on the right axis",
          "pie: composition with up to 6 slices; treemap: composition with many items",
          "scatter: two measures per item (x and y[0]); bubble: scatter + size column",
          "heatmap: a measure across two categories (x, series, y[0]), e.g. hours by person × day",
          "radar: compare a few items (series rows) across several measures (y columns)",
          "kpi: one row of headline numbers (e.g. an average or a comparison of 2-4 values)",
          "table: everything else",
        ].join("; "),
      ),
    x: z
      .string()
      .describe(
        "X axis / category column (e.g. name, year, month). In a scatter, the 1st measure",
      ),
    y: z
      .array(z.string())
      .min(1)
      .describe(
        "Numeric column(s) to plot. In a scatter, the 2nd measure. Bar/line/area put measures with very different scales on a second axis automatically; prefer combo when mixing hours with cost or a count",
      ),
    series: z
      .string()
      .optional()
      .catch(undefined)
      .describe(
        "Optional: column that splits the series when the result is in long format (e.g. day, model, hours -> series: model). Required for stacked-bar, stacked-area and heatmap",
      ),
    size: z
      .string()
      .optional()
      .catch(undefined)
      .describe("bubble only: numeric column for the bubble size"),
    drilldown: z
      .object({
        by: z
          .enum(DRILLDOWN_BY)
          .catch("none")
          .describe(
            "What the x value of a clicked item is (person alias, model, source, seat_type or day YYYY-MM-DD). The UI then opens that person's profile or the filtered people list straight from ClickHouse, without a new question",
          ),
        filters: filtersSchema
          .optional()
          .catch(undefined)
          .describe(
            "The WHERE of your query expressed as filters (e.g. days 30, source claude-code, seatType premium), so the clicked item's people match what the chart counted",
          ),
      })
      .optional()
      .catch(undefined),
  })
  .describe(
    "How to visualize the result. Use the column names/aliases from your SELECT",
  );

export const runQueryInput = z.object({
  title: z.string().describe("Short result title, in the response language"),
  query: z
    .string()
    .describe("A single ClickHouse SQL SELECT, with readable aliases"),
  chart: sqlChartSchema,
});

export type SqlChart = z.infer<typeof sqlChartSchema>;

type Common = { title: string; sql: string; attempt: number; chart: SqlChart };
export type RunQueryOutput =
  | (Common & { ok: true; columns: string[]; rows: unknown[][] })
  | (Common & { ok: false; error: string; gaveUp: boolean; hint?: string });

// "Unknown column/table" means the model guessed a name: answer with the real ones,
// so it fixes the SQL in one step instead of spending another attempt on describe_schema
const UNKNOWN_NAME =
  /UNKNOWN_IDENTIFIER|UNKNOWN_TABLE|Unknown expression|Missing columns|Unknown table/i;
let columnsHint: Promise<string> | undefined;
const getColumnsHint = () =>
  (columnsHint ??= describeSchema()
    .then(({ tables }) =>
      tables
        .map((t) => `${t.name}(${t.columns.map((c) => c.name).join(", ")})`)
        .join("; "),
    )
    .catch((error) => {
      columnsHint = undefined;
      throw error;
    }));

type McpCallResult = {
  isError?: boolean;
  structuredContent?: unknown;
  content?: { type: string; text?: string }[];
};

const textOf = (result: McpCallResult) =>
  result.content?.find((c) => c.type === "text")?.text ?? "";

// The MCP returns {columns, rows} as JSON text (in structuredContent.result and in content)
// The MCP serializes with Python's json, which writes NaN/Infinity (e.g. avgIf over an empty
// group) as bare tokens that JSON.parse rejects. They become null: a missing value, not an SQL error
const parseJson = (text: string) =>
  JSON.parse(
    text.replace(
      /([[,:]\s*)-?(?:NaN|Infinity)(?=\s*[,\]}])/g,
      (_, before: string) => `${before}null`,
    ),
  );

const parseRows = (result: McpCallResult) => {
  const structured = result.structuredContent as
    | { result?: unknown }
    | undefined;
  const raw = structured?.result ?? structured ?? textOf(result);
  const payload = (typeof raw === "string" ? parseJson(raw || "{}") : raw) as {
    columns?: string[];
    rows?: unknown[][];
  };
  return { columns: payload.columns ?? [], rows: payload.rows ?? [] };
};

// ClickHouse errors include the service host and version: we strip them before
// showing them on screen and returning them to the model, which only needs the cause
export const cleanError = (message: string) =>
  message
    .replace(/\(for url [^)]*\)/g, "")
    .replace(/\(version [^)]*\)/g, "")
    .replace(/https?:\/\/[^\s)]+/g, "<clickhouse>")
    .trim()
    .slice(0, 600);

const BLOCKED_MESSAGE =
  "campo bloqueado por privacidade: workspace.host_paths and the error attribute cannot be queried";

type McpRunner = (
  query: string,
  options: Parameters<NonNullable<Tool["execute"]>>[1],
) => Promise<McpCallResult>;

const runOnMcp =
  (mcpRunQuery: Tool): McpRunner =>
  async (query, options) =>
    (await mcpRunQuery.execute!({ query }, options)) as McpCallResult;

// Wraps the MCP run_query: counts failures per message and returns useful errors
// so the model can fix itself. After N failures, it tells the model to give up.
export const createRunQueryTool = (
  mcpRunQuery: Tool,
  state: SqlState = { failures: 0 },
  loadPeopleFn: PeopleLoader = defaultPeopleLoader,
) => {
  const callMcp = runOnMcp(mcpRunQuery);
  return tool({
    description: `Runs a SELECT on ClickHouse (database "${config.clickhouse.database}") through the official MCP server. Tables: metrics_daily (preferred), metrics, events, spans, user_first_seen. People appear as aliases (u-xxxxxxxx): use them in SQL as if they were the e-mail. Use it when no other tool answers the question. Call describe_schema first to see the columns and rules. Always pick how to visualize it in chart.`,
    inputSchema: runQueryInput,
    execute: async (
      { query, title, chart },
      options,
    ): Promise<RunQueryOutput> => {
      const common = { title, chart, sql: query, attempt: state.failures + 1 };
      if (state.failures >= config.llm.maxSqlFailures) {
        return {
          ...common,
          ok: false,
          gaveUp: true,
          error: "Attempt limit reached",
        };
      }
      if (blockedField(query)) {
        state.failures++;
        return { ...common, ok: false, gaveUp: false, error: BLOCKED_MESSAGE };
      }
      try {
        const people = await loadPeopleFn(options.abortSignal);
        const result = await callMcp(aliasesToEmails(query, people), options);
        if (result.isError) throw new Error(textOf(result));
        return { ...common, ok: true, ...parseRows(result) };
      } catch (error) {
        state.failures++;
        const message = error instanceof Error ? error.message : String(error);
        const hint = UNKNOWN_NAME.test(message)
          ? await getColumnsHint().catch(() => undefined)
          : undefined;
        return {
          ...common,
          ok: false,
          gaveUp: false,
          error: cleanError(message),
          ...(hint ? { hint: `Existing tables and columns: ${hint}` } : {}),
        };
      }
    },
    toModelOutput: ({ output }) => {
      if (output.ok) {
        const table = forModelTable({
          columns: output.columns,
          rows: output.rows.slice(0, 20),
        });
        return {
          type: "json",
          value: {
            columns: table.columns,
            totalRows: output.rows.length,
            sample: table.rows as JSONValue[],
            note: "The user is already seeing the chart/table. Comment on the highlights in 1-3 sentences. Cost is an estimate at API prices, not an invoice.",
          },
        };
      }
      if (output.gaveUp) {
        return {
          type: "text",
          value:
            "Do not try any more SQL. Explain to the user that it was not possible to answer and suggest rephrasing.",
        };
      }
      return {
        type: "text",
        value: forModel(
          `ClickHouse error (attempt ${output.attempt} of ${config.llm.maxSqlFailures}): ${output.error}\n${output.hint ? `${output.hint}\nFix the SQL using only these names.` : "Fix the SQL. If the error is about a column or table, call describe_schema."}`,
        ),
      };
    },
  });
};
