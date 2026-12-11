import { tool } from "ai";
import { z } from "zod";
import { METRICS, metricKeys } from "../queries/catalog.ts";
import { filtersSchema } from "../queries/filters.ts";
import { compareScatter, type ScatterMetric } from "../queries/scatter.ts";
import { summarizeForModel } from "./model-output.ts";
import type { ScatterOutput } from "./outputs.ts";
import {
  defaultPeopleLoader,
  resolveUserFilter,
  type PeopleLoader,
} from "./people.ts";

const scatterMetricKeys = metricKeys.filter(
  (key): key is ScatterMetric => key !== "users",
) as [ScatterMetric, ...ScatterMetric[]];

export const compareScatterInput = z
  .object({
    title: z.string().describe("Short chart title, in the response language"),
    x: z.enum(scatterMetricKeys).describe("X axis"),
    y: z.enum(scatterMetricKeys).describe("Y axis"),
    size: z
      .enum(scatterMetricKeys)
      .default("tokens")
      .describe("Bubble size (bubble variant only)"),
    variant: z.enum(["scatter", "bubble"]).default("scatter"),
    filters: filtersSchema.optional(),
  })
  .refine((input) => input.x !== input.y, {
    message: "x and y must be different metrics",
    path: ["y"],
  });

export type CompareScatterInput = z.infer<typeof compareScatterInput>;

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

export const createCompareScatterTool = (
  loadPeopleFn: PeopleLoader = defaultPeopleLoader,
) =>
  tool({
    description:
      "Compares people on two usage metrics (e.g. active hours x estimated cost). One point per person. Renders a scatter or bubble chart.",
    inputSchema: compareScatterInput,
    execute: async (input, { abortSignal }): Promise<ScatterOutput> => {
      const filters = await resolveUserFilter(
        input.filters,
        loadPeopleFn,
        abortSignal,
      );
      const result = await compareScatter({
        x: input.x,
        y: input.y,
        size: input.size,
        filters,
        signal: abortSignal,
      });
      return {
        ...result,
        title: input.title,
        variant: input.variant,
        x: input.x,
        y: input.y,
        size: input.size,
        xLabel: METRICS[input.x].label,
        yLabel: METRICS[input.y].label,
        sizeLabel: METRICS[input.size].label,
        filters: input.filters ?? {},
      };
    },
    toModelOutput: ({ output }) =>
      summarizeForModel(output, 0, {
        avgX: average(output.rows.map((row) => row.x)),
        avgY: average(output.rows.map((row) => row.y)),
      }),
  });

export const compareScatterTool = createCompareScatterTool();
