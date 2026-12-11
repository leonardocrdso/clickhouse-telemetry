"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { useI18n } from "@/components/i18n/locale-provider";
import { DrilldownPanel } from "../drilldown/drilldown-panel";
import { useDrilldown } from "../drilldown/use-drilldown";
import { chartColor } from "../format";
import { ToolCard } from "../tool-card";
import type { TrendOutput } from "../types";

type SeriesKey = { name: string; key: string };

const toSeriesKeys = (series: string[]): SeriesKey[] =>
  series.map((name, index) => ({ name, key: `s${index}` }));

const toChartRows = (rows: TrendOutput["rows"], keys: SeriesKey[]) =>
  rows.map((row) => ({
    period: row.period,
    ...Object.fromEntries(keys.map(({ name, key }) => [key, row[name]])),
  }));

export const TrendChart = ({ output }: { output: TrendOutput }) => {
  const drilldown = useDrilldown();
  const { t, fmt } = useI18n();
  const keys = toSeriesKeys(output.series);
  const data = toChartRows(output.rows, keys);
  const isDaily = output.grain === "day";
  const config: ChartConfig = Object.fromEntries(
    keys.map(({ name, key }, i) => [
      key,
      {
        label: name === "total" ? t.metrics[output.metric] : name,
        color: chartColor(i),
      },
    ]),
  );

  const onSelectDay = (day: unknown) => {
    if (!isDaily || typeof day !== "string") return;
    drilldown.open(`${t.card.people} · ${day}`, {
      kind: "users",
      filters: { ...output.filters, day },
    });
  };

  const isArea = output.variant !== "line";
  const Chart = isArea ? AreaChart : LineChart;

  return (
    <ToolCard
      title={output.title}
      badge={`${output.variant} · ${output.grain}`}
      stats={output.stats}
      sql={output.sql}
      params={output.params}
    >
      <ChartContainer config={config} className="aspect-auto h-80 w-full">
        <Chart
          data={data}
          className={isDaily ? "cursor-pointer" : undefined}
          onClick={(state) => onSelectDay(state?.activeLabel)}
        >
          <CartesianGrid vertical={false} />
          <XAxis dataKey="period" tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={fmt.compact} />
          <ChartTooltip content={<ChartTooltipContent />} />
          {keys.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
          {keys.map(({ key }, i) =>
            isArea ? (
              <Area
                key={key}
                dataKey={key}
                type="monotone"
                fill={chartColor(i)}
                stroke={chartColor(i)}
                fillOpacity={0.3}
                stackId={
                  output.variant === "stacked-area" ? "stack" : undefined
                }
              />
            ) : (
              <Line
                key={key}
                dataKey={key}
                type="monotone"
                stroke={chartColor(i)}
                strokeWidth={2}
                dot={false}
              />
            ),
          )}
        </Chart>
      </ChartContainer>
      {isDaily && (
        <p className="text-muted-foreground mt-1 text-xs">
          {t.card.clickDay} · {t.card.daysBrt}
        </p>
      )}
      <DrilldownPanel drilldown={drilldown} />
    </ToolCard>
  );
};
