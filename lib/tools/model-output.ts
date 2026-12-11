import type { JSONValue } from "ai";
import type { QueryStats } from "../clickhouse/run-query.ts";
import { forModel } from "../privacy/for-model.ts";

type Summarizable = {
  title: string;
  rows: object[];
  stats: QueryStats;
};

export const COST_NOTE =
  "Cost is an estimate at API list prices (custo estimado), not an invoice.";
const CHART_NOTE =
  "The user is already seeing the full chart. Comment on the highlights in 1-3 sentences, without repeating the table.";

export const modelJson = (value: Record<string, JSONValue>) => ({
  type: "json" as const,
  value: forModel(value),
});

export const summarizeForModel = (
  { title, rows, stats }: Summarizable,
  sampleSize = 5,
  extra: Record<string, JSONValue> = {},
) =>
  modelJson({
    title,
    totalRows: rows.length,
    sample: rows.slice(0, sampleSize) as JSONValue[],
    ...extra,
    elapsedMs: stats.elapsedMs,
    readRows: stats.readRows,
    note: `${CHART_NOTE} ${COST_NOTE}`,
  });
