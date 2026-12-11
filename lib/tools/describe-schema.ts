import { tool } from "ai";
import { z } from "zod";
import { describeSchema } from "../queries/schema.ts";

export const describeSchemaInput = z.object({
  tables: z
    .array(z.string())
    .optional()
    .describe("Optional: only these tables. Omit to see all of them"),
});

export const describeSchemaTool = tool({
  description:
    "Shows the telemetry tables (metrics_daily, metrics, events, spans, user_first_seen), columns with types and descriptions, the join keys and ClickHouse SQL rules. Call it BEFORE writing SQL in run_query.",
  inputSchema: describeSchemaInput,
  execute: async ({ tables }, { abortSignal }) =>
    describeSchema({ tables, signal: abortSignal }),
  toModelOutput: ({ output }) => ({
    type: "text",
    value: [
      "TABLES (telemetry database):",
      ...output.tables.map(
        (table) =>
          `- ${table.name} (${table.rows ?? "?"} rows)${table.comment ? `: ${table.comment}` : ""}\n  ${table.columns
            .map(
              (c) =>
                `${c.name} ${c.type}${c.comment ? ` -- ${c.comment}` : ""}`,
            )
            .join("\n  ")}`,
      ),
      "JOINS:",
      ...output.relations.map((r) => `- ${r.from} -> ${r.to}: ${r.how}`),
      "RULES:",
      ...output.rules.map((rule) => `- ${rule}`),
    ].join("\n"),
  }),
});
