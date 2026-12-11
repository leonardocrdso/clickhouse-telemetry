import { tool } from "ai";
import { z } from "zod";
import { config } from "../../config.ts";
import { seatReview, type SeatReviewRow } from "../queries/users.ts";
import { COST_NOTE, modelJson } from "./model-output.ts";
import type { SeatReviewOutput } from "./outputs.ts";

const CANDIDATE_SAMPLE = 10;

export const seatReviewInput = z.object({
  title: z.string().describe("Short table title, in the response language"),
  days: z
    .number()
    .int()
    .min(1)
    .max(config.usage.maxWindowDays)
    .optional()
    .describe(`Window in days (default ${config.usage.defaultWindowDays})`),
});

export type SeatReviewInput = z.infer<typeof seatReviewInput>;

const countByClass = (rows: SeatReviewRow[]) =>
  rows.reduce<Record<string, number>>((counts, row) => {
    counts[row.class] = (counts[row.class] ?? 0) + 1;
    return counts;
  }, {});

const PRICE_NOTE =
  "Seat price is not configured: do not state savings in money.";

export const seatReviewTool = tool({
  description:
    "Seat decision table per person: classification (inactive, low, downgrade, ok), hours, estimated cost, seat type, last active day, plus totals and potential savings. Includes people who did not use AI in the window. Use it for seat cuts, downgrades and license reviews.",
  inputSchema: seatReviewInput,
  execute: async (
    { title, days },
    { abortSignal },
  ): Promise<SeatReviewOutput> => {
    const {
      rows,
      savings,
      stats,
      sql,
      days: window,
    } = await seatReview({ days }, abortSignal);
    return { title, days: window, rows, savings, stats, sql };
  },
  toModelOutput: ({ output }) =>
    modelJson({
      title: output.title,
      days: output.days,
      totalPeople: output.rows.length,
      byClass: countByClass(output.rows),
      savings: output.savings,
      candidates: output.rows
        .filter((row) => row.class !== "ok")
        .slice(0, CANDIDATE_SAMPLE),
      elapsedMs: output.stats.elapsedMs,
      note: `The user is already seeing the full table. Comment on the highlights in 1-3 sentences. ${COST_NOTE}${output.savings.monthlyUsd === null ? ` ${PRICE_NOTE}` : ""}`,
    }),
});
