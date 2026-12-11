import { tool } from "ai";
import { z } from "zod";
import { config } from "../../config.ts";
import {
  DIMENSIONS,
  METRICS,
  dimensionKeys,
  metricKeys,
} from "../queries/catalog.ts";
import { filtersSchema } from "../queries/filters.ts";
import { trendOverTime } from "../queries/trend.ts";
import { lenientInt } from "./lenient.ts";
import { summarizeForModel } from "./model-output.ts";
import type { TrendOutput } from "./outputs.ts";
import {
  defaultPeopleLoader,
  resolveUserFilter,
  type PeopleLoader,
} from "./people.ts";

export const trendOverTimeInput = z.object({
  title: z.string().describe("Short chart title, in the response language"),
  metric: z.enum(metricKeys),
  grain: z.enum(["day", "week", "month"]).default("day"),
  seriesBy: z
    .enum(dimensionKeys)
    .optional()
    .describe(
      "Splits into one line per person/model/source/seat_type. Omit for a single line",
    ),
  seriesLimit: lenientInt(2, config.queries.maxTrendSeries, 4),
  variant: z
    .enum(["line", "area", "stacked-area"], {
      error:
        "trend_over_time only draws line, area or stacked-area per day, week or month. For another chart type, call run_query",
    })
    .default("line")
    .describe("stacked-area only makes sense with seriesBy"),
  filters: filtersSchema.optional(),
});

export type TrendOverTimeInput = z.infer<typeof trendOverTimeInput>;

export const createTrendOverTimeTool = (
  loadPeopleFn: PeopleLoader = defaultPeopleLoader,
) =>
  tool({
    description:
      "Evolution of a usage metric per day, week or month, optionally one line per person, model, source or seat type (top N series). Renders a line or area chart.",
    inputSchema: trendOverTimeInput,
    execute: async (input, { abortSignal }): Promise<TrendOutput> => {
      const filters = await resolveUserFilter(
        input.filters,
        loadPeopleFn,
        abortSignal,
      );
      const result = await trendOverTime({
        metric: input.metric,
        grain: input.grain,
        seriesBy: input.seriesBy,
        seriesLimit: input.seriesLimit,
        filters,
        signal: abortSignal,
      });
      return {
        ...result,
        title: input.title,
        variant:
          input.variant === "stacked-area" && !input.seriesBy
            ? "area"
            : input.variant,
        grain: input.grain,
        seriesBy: input.seriesBy,
        metric: input.metric,
        seriesLabel: input.seriesBy
          ? DIMENSIONS[input.seriesBy].label
          : undefined,
        metricLabel: METRICS[input.metric].label,
        filters: input.filters ?? {},
      };
    },
    toModelOutput: ({ output }) =>
      summarizeForModel(output, 3, { series: output.series }),
  });

export const trendOverTimeTool = createTrendOverTimeTool();
