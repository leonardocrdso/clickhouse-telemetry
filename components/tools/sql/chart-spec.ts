import type { DrilldownRequest } from "../../../lib/drilldown/schema.ts";
import type { Filters } from "../../../lib/queries/filters.ts";
import { SEAT_TYPES } from "../../../lib/seats.ts";
import type { SqlChart } from "../../../lib/tools/run-query.ts";

export type Row = Record<string, unknown>;
export type ChartType = Exclude<SqlChart["type"], "table">;
export type Drawable = Omit<SqlChart, "type"> & { type: ChartType };

export const MAX_SERIES = 6;
const MAX_PIE_SLICES = 6;
const MAX_KPI_ROWS = 4;
const SECOND_AXIS_RATIO = 20;

const isNumeric = (rows: Row[], column: string) =>
  rows.every((row) => row[column] == null || typeof row[column] === "number") &&
  rows.some((row) => typeof row[column] === "number");

export const toRows = (columns: string[], rows: unknown[][]): Row[] =>
  rows.map((row) => Object.fromEntries(columns.map((col, i) => [col, row[i]])));

export const resolveChart = (
  chart: SqlChart,
  columns: string[],
  rows: Row[],
): Drawable | undefined => {
  if (chart.type === "table" || rows.length === 0) return undefined;
  const type: ChartType = chart.type;
  const y = chart.y.filter(
    (col) => columns.includes(col) && isNumeric(rows, col),
  );
  const hasX = columns.includes(chart.x);
  const series =
    chart.series && columns.includes(chart.series) ? chart.series : undefined;

  if (chart.type === "kpi") {
    const values = y.length
      ? y
      : columns.filter((col) => col !== chart.x && isNumeric(rows, col));
    if (!values.length || rows.length > MAX_KPI_ROWS) return undefined;
    return { ...chart, type: "kpi", y: values, series };
  }
  if (!hasX || !y.length) return undefined;

  const base: Drawable = { ...chart, type, y, series };
  switch (type) {
    case "scatter":
    case "bubble": {
      if (!isNumeric(rows, chart.x)) return undefined;
      const size =
        chart.size &&
        columns.includes(chart.size) &&
        isNumeric(rows, chart.size)
          ? chart.size
          : undefined;
      if (type === "bubble" && !size)
        return { ...base, type: "scatter", size: undefined };
      return { ...base, size };
    }
    case "pie":
      return rows.length > MAX_PIE_SLICES + 2
        ? { ...base, type: "treemap" }
        : base;
    case "stacked-bar":
    case "stacked-area":
      if (!series && y.length < 2)
        return { ...base, type: type === "stacked-bar" ? "bar" : "area" };
      return base;
    case "heatmap":
      return series ? base : { ...base, type: "bar" };
    case "combo":
      return y.length >= 2 ? base : { ...base, type: "bar" };
    case "radar":
      return y.length >= 3 ? base : { ...base, type: "bar" };
    default:
      return base;
  }
};

export const pivotSeries = (
  rows: Row[],
  x: string,
  series: string,
  y: string,
  limit = MAX_SERIES,
) => {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = String(row[series]);
    totals.set(key, (totals.get(key) ?? 0) + Number(row[y] ?? 0));
  }
  const keep = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key]) => key);

  const byX = new Map<string, Row>();
  for (const row of rows) {
    const key = String(row[series]);
    if (!keep.includes(key)) continue;
    const point = byX.get(String(row[x])) ?? { [x]: row[x] };
    point[key] = row[y];
    byX.set(String(row[x]), point);
  }
  return { rows: [...byX.values()], y: keep };
};

const maxAbs = (rows: Row[], column: string) =>
  Math.max(0, ...rows.map((row) => Math.abs(Number(row[column]) || 0)));

export const splitAxes = (
  rows: Row[],
  y: string[],
  combo = false,
): { left: string[]; right: string[] } => {
  if (y.length < 2) return { left: y, right: [] };
  if (combo) return { left: [y[0]!], right: y.slice(1) };
  const largest = Math.max(...y.map((col) => maxAbs(rows, col)));
  const right = y.filter(
    (col) => maxAbs(rows, col) * SECOND_AXIS_RATIO < largest,
  );
  return right.length === y.length
    ? { left: y, right: [] }
    : { left: y.filter((col) => !right.includes(col)), right };
};

export const heatmapGrid = (
  rows: Row[],
  x: string,
  series: string,
  y: string,
) => {
  const xs = [...new Set(rows.map((row) => String(row[x])))];
  const ys = [...new Set(rows.map((row) => String(row[series])))];
  const cells = new Map<string, number>();
  for (const row of rows) {
    const value = row[y];
    if (typeof value === "number" && Number.isFinite(value))
      cells.set(`${row[x]}\u0000${row[series]}`, value);
  }
  const values = [...cells.values()].filter(Number.isFinite);
  return {
    xs,
    ys,
    value: (xValue: string, yValue: string) =>
      cells.get(`${xValue}\u0000${yValue}`),
    min: Math.min(...values),
    max: Math.max(...values),
  };
};

export const radarData = (rows: Row[], x: string, y: string[]) => {
  const items = rows.slice(0, MAX_SERIES);
  const data = y.map((measure) => {
    const max = maxAbs(items, measure) || 1;
    const point: Row = { measure };
    for (const row of items) {
      point[String(row[x])] = Math.round((Number(row[measure]) / max) * 100);
    }
    return point;
  });
  return { data, items: items.map((row) => String(row[x])) };
};

const GUESS: [RegExp, NonNullable<SqlChart["drilldown"]>["by"]][] = [
  [/^(user|user_email|email|pessoa|person|usuario|usu[aá]rio)$/i, "user"],
  [/^(model|modelo)$/i, "model"],
  [/^(source|fonte|origem)$/i, "source"],
  [/seat|assento/i, "seat_type"],
  [/^(day|dia|date|data)$/i, "day"],
];

export const guessDrilldownBy = (column: string) =>
  GUESS.find(([pattern]) => pattern.test(column))?.[1] ?? "none";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const usersWith = (filters: Filters): DrilldownRequest => ({
  kind: "users",
  filters,
});

export const requestFor = (
  by: ReturnType<typeof guessDrilldownBy>,
  value: unknown,
  base: Filters,
): DrilldownRequest | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value);

  switch (by) {
    case "user":
      return { kind: "user", user: text };
    case "model":
      return usersWith({ ...base, model: text });
    case "source":
      return usersWith({ ...base, source: text });
    case "seat_type": {
      const seatType = SEAT_TYPES.find((seat) => seat === text.toLowerCase());
      return seatType ? usersWith({ ...base, seatType }) : undefined;
    }
    case "day": {
      const day = text.slice(0, 10);
      return ISO_DAY.test(day) ? usersWith({ ...base, day }) : undefined;
    }
    default:
      return undefined;
  }
};

export const drilldownFor = (
  chart: SqlChart,
  row: Row,
): DrilldownRequest | undefined => {
  const by =
    chart.drilldown?.by && chart.drilldown.by !== "none"
      ? chart.drilldown.by
      : guessDrilldownBy(chart.x);
  const request = requestFor(by, row[chart.x], chart.drilldown?.filters ?? {});
  if (request?.kind !== "users" || !chart.series) return request;

  const narrowed = requestFor(
    guessDrilldownBy(chart.series),
    row[chart.series],
    request.filters,
  );
  return narrowed?.kind === "users" ? narrowed : request;
};
