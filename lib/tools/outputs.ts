import type { QueryResult, QueryStats } from "../clickhouse/run-query.ts";
import type { Dimension, Metric } from "../queries/catalog.ts";
import type { Filters } from "../queries/filters.ts";
import type { RankOrder, RankRow } from "../queries/rank.ts";
import type { ScatterMetric, ScatterRow } from "../queries/scatter.ts";
import type { Grain, TrendPoint } from "../queries/trend.ts";
import type { SeatSavings } from "../seats.ts";
import type { SeatReviewRow, UserProfile } from "../queries/users.ts";

export type RankOutput = QueryResult<RankRow> & {
  title: string;
  variant: "bar" | "horizontal-bar" | "pie" | "treemap";
  dimension: Dimension;
  metric: Metric;
  order: RankOrder;
  dimensionLabel: string;
  metricLabel: string;
  filters: Filters;
};

export type TrendOutput = QueryResult<TrendPoint> & {
  series: string[];
  title: string;
  variant: "line" | "area" | "stacked-area";
  grain: Grain;
  seriesBy?: Dimension;
  metric: Metric;
  seriesLabel?: string;
  metricLabel: string;
  filters: Filters;
};

export type ScatterOutput = QueryResult<ScatterRow> & {
  title: string;
  variant: "scatter" | "bubble";
  x: ScatterMetric;
  y: ScatterMetric;
  size: ScatterMetric;
  xLabel: string;
  yLabel: string;
  sizeLabel: string;
  filters: Filters;
};

export type UserProfileOutput = UserProfile & { title: string };

export type SeatReviewOutput = {
  title: string;
  days: number;
  rows: SeatReviewRow[];
  savings: SeatSavings;
  stats: QueryStats;
  sql: string;
};
