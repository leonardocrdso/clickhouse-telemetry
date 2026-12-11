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
import { rankBy } from "../queries/rank.ts";
import { lenientInt } from "./lenient.ts";
import { summarizeForModel } from "./model-output.ts";
import type { RankOutput } from "./outputs.ts";
import {
  defaultPeopleLoader,
  resolveUserFilter,
  type PeopleLoader,
} from "./people.ts";

export const rankByInput = z.object({
  title: z.string().describe("Short chart title, in the response language"),
  dimension: z
    .enum(dimensionKeys)
    .describe(
      "What goes in each bar: user, model (only meaningful for cost_usd and tokens), source or seat_type",
    ),
  metric: z.enum(metricKeys).describe("How to sort/measure"),
  order: z
    .enum(["desc", "asc"])
    .default("desc")
    .describe('"asc" answers "who uses the least"'),
  limit: lenientInt(1, config.queries.maxRankItems, 10),
  variant: z
    .enum(["bar", "horizontal-bar", "pie", "treemap"])
    .default("bar")
    .describe(
      `pie only for composition with few slices (at most ${config.queries.maxPieSlices}, extra slices are dropped); treemap for composition with many items; horizontal-bar for long names`,
    ),
  filters: filtersSchema.optional(),
});

export type RankByInput = z.infer<typeof rankByInput>;

export const createRankByTool = (
  loadPeopleFn: PeopleLoader = defaultPeopleLoader,
) =>
  tool({
    description:
      "Ranking (top N) of people, models, sources or seat types by a usage metric (active hours, estimated cost, tokens, sessions, lines of code, commits...). Renders bars, a pie or a treemap.",
    inputSchema: rankByInput,
    execute: async (params, { abortSignal }): Promise<RankOutput> => {
      const limit =
        params.variant === "pie"
          ? Math.min(params.limit, config.queries.maxPieSlices)
          : params.limit;
      const filters = await resolveUserFilter(
        params.filters,
        loadPeopleFn,
        abortSignal,
      );
      const result = await rankBy({
        dimension: params.dimension,
        metric: params.metric,
        order: params.order,
        limit,
        filters,
        signal: abortSignal,
      });
      return {
        ...result,
        title: params.title,
        variant: params.variant,
        dimension: params.dimension,
        metric: params.metric,
        order: params.order,
        dimensionLabel: DIMENSIONS[params.dimension].label,
        metricLabel: METRICS[params.metric].label,
        filters: params.filters ?? {},
      };
    },
    toModelOutput: ({ output }) => summarizeForModel(output),
  });

export const rankByTool = createRankByTool();
