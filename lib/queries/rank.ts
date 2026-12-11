import { config } from "../../config.ts";
import { runQuery } from "../clickhouse/run-query.ts";
import { DIMENSIONS, METRICS, type Dimension, type Metric } from "./catalog.ts";
import { buildWhere, type Filters } from "./filters.ts";

export type RankRow = { label: string; value: number };

export type RankOrder = "desc" | "asc";

type RankInput = {
  dimension: Dimension;
  metric: Metric;
  limit?: number;
  order?: RankOrder;
  filters?: Filters;
  signal?: AbortSignal;
};

export const rankBy = ({
  dimension,
  metric,
  limit = 10,
  order = "desc",
  filters,
  signal,
}: RankInput) => {
  const { where, params } = buildWhere(filters);
  const direction = order === "asc" ? "ASC" : "DESC";

  const sql = `
SELECT
  ${DIMENSIONS[dimension].sql} AS label,
  ${METRICS[metric].sql} AS value
FROM metrics_daily
${DIMENSIONS[dimension].join}
${where}
GROUP BY label
HAVING label != ''
ORDER BY value ${direction}, label
LIMIT {limit:UInt8}`;

  return runQuery<RankRow>({
    sql,
    params: { ...params, limit: Math.min(limit, config.queries.maxRankItems) },
    signal,
  });
};
