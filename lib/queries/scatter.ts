import { config } from "../../config.ts";
import { runQuery } from "../clickhouse/run-query.ts";
import { METRICS, type Metric } from "./catalog.ts";
import { buildWhere, type Filters } from "./filters.ts";

export type ScatterMetric = Exclude<Metric, "users">;

export type ScatterRow = {
  label: string;
  x: number;
  y: number;
  size: number;
};

type ScatterInput = {
  x: ScatterMetric;
  y: ScatterMetric;
  size?: ScatterMetric;
  filters?: Filters;
  signal?: AbortSignal;
};

export const compareScatter = ({
  x,
  y,
  size = "tokens",
  filters,
  signal,
}: ScatterInput) => {
  const { where, params } = buildWhere(filters);

  const sql = `
SELECT
  user_email AS label,
  ${METRICS[x].sql} AS x,
  ${METRICS[y].sql} AS y,
  ${METRICS[size].sql} AS size
FROM metrics_daily
${where}
GROUP BY label
HAVING x > 0 OR y > 0
ORDER BY y DESC, label
LIMIT {limit:UInt16}`;

  return runQuery<ScatterRow>({
    sql,
    params: { ...params, limit: config.queries.maxUsers },
    signal,
  });
};
