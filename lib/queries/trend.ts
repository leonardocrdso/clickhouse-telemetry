import { config } from "../../config.ts";
import { runQuery } from "../clickhouse/run-query.ts";
import { DIMENSIONS, METRICS, type Dimension, type Metric } from "./catalog.ts";
import { buildWhere, type Filters } from "./filters.ts";

export type Grain = "day" | "week" | "month";

export type TrendPoint = { period: string } & Record<string, number | string>;

type TrendInput = {
  metric: Metric;
  grain?: Grain;
  seriesBy?: Dimension;
  seriesLimit?: number;
  filters?: Filters;
  signal?: AbortSignal;
};

type TrendRow = { period: string; series: string; value: number };

const PERIOD_SQL: Record<Grain, string> = {
  day: "day",
  week: "toStartOfWeek(day, 1)",
  month: "toStartOfMonth(day)",
};

const seriesSql = (seriesBy: Dimension | undefined) =>
  seriesBy ? DIMENSIONS[seriesBy].sql : "'total'";

const topSeriesFilter = (
  seriesBy: Dimension,
  metricSql: string,
  where: string,
) => `
HAVING series != '' AND series IN (
  SELECT ${DIMENSIONS[seriesBy].sql} AS s
  FROM metrics_daily
  ${DIMENSIONS[seriesBy].join}
  ${where}
  GROUP BY s
  HAVING s != ''
  ORDER BY ${metricSql} DESC
  LIMIT {seriesLimit:UInt8}
)`;

export const trendOverTime = async ({
  metric,
  grain = "day",
  seriesBy,
  seriesLimit = 4,
  filters,
  signal,
}: TrendInput) => {
  const { where, params } = buildWhere(filters);
  const metricSql = METRICS[metric].sql;
  const join = seriesBy ? DIMENSIONS[seriesBy].join : "";
  const topSeries = seriesBy ? topSeriesFilter(seriesBy, metricSql, where) : "";

  const sql = `
SELECT
  toString(${PERIOD_SQL[grain]}) AS period,
  ${seriesSql(seriesBy)} AS series,
  ${metricSql} AS value
FROM metrics_daily
${join}
${where}
GROUP BY period, series
${topSeries}
ORDER BY period`;

  const result = await runQuery<TrendRow>({
    sql,
    params: {
      ...params,
      seriesLimit: Math.min(seriesLimit, config.queries.maxTrendSeries),
    },
    signal,
  });

  return {
    ...result,
    rows: pivot(result.rows),
    series: [...new Set(result.rows.map((row) => row.series))],
  };
};

const pivot = (rows: TrendRow[]) => {
  const byPeriod = new Map<string, TrendPoint>();
  for (const { period, series, value } of rows) {
    const point = byPeriod.get(period) ?? ({ period } as TrendPoint);
    point[series] = value;
    byPeriod.set(period, point);
  }
  return [...byPeriod.values()];
};
