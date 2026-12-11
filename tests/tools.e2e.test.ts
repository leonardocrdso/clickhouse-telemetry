import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getClient } from "../lib/clickhouse/client.ts";
import { aliasFor, loadPeople } from "../lib/privacy/aliases.ts";
import {
  compareScatterInput,
  compareScatterTool,
} from "../lib/tools/compare-scatter.ts";
import type {
  RankOutput,
  ScatterOutput,
  SeatReviewOutput,
  TrendOutput,
  UserProfileOutput,
} from "../lib/tools/outputs.ts";
import { rankByInput, rankByTool } from "../lib/tools/rank-by.ts";
import { seatReviewInput, seatReviewTool } from "../lib/tools/seat-review.ts";
import { showUserInput, showUserTool } from "../lib/tools/show-user.ts";
import {
  trendOverTimeInput,
  trendOverTimeTool,
} from "../lib/tools/trend-over-time.ts";

type AnyTool = { execute?: Function; toModelOutput?: Function };
const options = { toolCallId: "test", messages: [], abortSignal: undefined };

const run = async <O>(tool: AnyTool, input: unknown) =>
  (await tool.execute!(input, options)) as O;

const modelOutput = (tool: AnyTool, input: unknown, output: unknown) =>
  tool.toModelOutput!({ toolCallId: "test", input, output }) as {
    type: string;
    value: Record<string, unknown>;
  };

describe("Telemetry tools (no LLM, read-only DB)", () => {
  after(() => getClient().close());

  let topEmail = "";
  let topAlias = "";
  before(async () => {
    const top = await run<RankOutput>(
      rankByTool,
      rankByInput.parse({
        title: "x",
        dimension: "user",
        metric: "active_hours",
        limit: 1,
      }),
    );
    topEmail = top.rows[0]!.label;
    topAlias = aliasFor(topEmail);
  });

  it("rank_by: users by hours, asc and desc, UI gets e-mails", async () => {
    const input = rankByInput.parse({
      title: "Top",
      dimension: "user",
      metric: "active_hours",
      limit: 8,
    });
    const output = await run<RankOutput>(rankByTool, input);
    assert.equal(output.rows.length, 8);
    assert.equal(output.variant, "bar");
    assert.equal(output.metricLabel, "Active hours");
    assert.ok(output.rows[0]!.label.includes("@"));

    const asc = await run<RankOutput>(rankByTool, { ...input, order: "asc" });
    assert.ok(asc.rows[0]!.value <= output.rows[0]!.value);
  });

  it("rank_by: a pie is clamped instead of rejected", async () => {
    const output = await run<RankOutput>(
      rankByTool,
      rankByInput.parse({
        title: "x",
        dimension: "user",
        metric: "cost_usd",
        variant: "pie",
        limit: 20,
      }),
    );
    assert.equal(output.variant, "pie");
    assert.ok(output.rows.length <= 6);
  });

  it("rank_by: a user alias filter is resolved to the e-mail", async () => {
    const output = await run<RankOutput>(
      rankByTool,
      rankByInput.parse({
        title: "x",
        dimension: "model",
        metric: "cost_usd",
        filters: { user: topAlias, days: 90 },
      }),
    );
    assert.equal(output.filters.user, topAlias);
    assert.equal(output.params.user, topEmail);
  });

  it("trend_over_time: weekly series by seat type; stacked-area without series is area", async () => {
    const output = await run<TrendOutput>(
      trendOverTimeTool,
      trendOverTimeInput.parse({
        title: "t",
        metric: "active_hours",
        grain: "week",
        seriesBy: "seat_type",
        variant: "stacked-area",
        filters: { days: 60 },
      }),
    );
    assert.ok(output.rows.length > 0);
    assert.ok(output.series.length >= 1);
    assert.equal(output.variant, "stacked-area");

    const plain = await run<TrendOutput>(
      trendOverTimeTool,
      trendOverTimeInput.parse({
        title: "t",
        metric: "cost_usd",
        variant: "stacked-area",
      }),
    );
    assert.equal(plain.variant, "area");
    assert.deepEqual(plain.series, ["total"]);
  });

  it("compare_scatter: one point per person", async () => {
    const input = compareScatterInput.parse({
      title: "s",
      x: "active_hours",
      y: "cost_usd",
    });
    const output = await run<ScatterOutput>(compareScatterTool, input);
    assert.ok(output.rows.length > 5);
    assert.equal(output.xLabel, "Active hours");
    const summary = modelOutput(compareScatterTool, input, output);
    assert.equal((summary.value.sample as unknown[]).length, 0);
    assert.equal(typeof summary.value.avgX, "number");
  });

  it("show_user: profile for an alias; the model sees no e-mail", async () => {
    const input = showUserInput.parse({ title: "p", user: topAlias });
    const output = await run<UserProfileOutput>(showUserTool, input);
    assert.equal(output.userEmail, topEmail);
    assert.ok(["premium", "standard", "unknown"].includes(output.seatType));
    assert.ok(output.hoursByDay.length > 0);
    const json = JSON.stringify(modelOutput(showUserTool, input, output));
    assert.doesNotMatch(json, /@/);
    assert.ok(json.includes(topAlias));
  });

  it("seat_review: classified rows and a sanitized summary", async () => {
    const input = seatReviewInput.parse({ title: "r" });
    const output = await run<SeatReviewOutput>(seatReviewTool, input);
    const people = await loadPeople();
    assert.ok(output.rows.length >= people.all.length * 0.9);
    assert.ok(output.rows.every((row) => row.class && row.seatType));
    const summary = modelOutput(seatReviewTool, input, output);
    assert.doesNotMatch(JSON.stringify(summary), /@/);
  });

  it("every model output is free of e-mails for real data", async () => {
    const rank = rankByInput.parse({
      title: "x",
      dimension: "user",
      metric: "cost_usd",
    });
    const rankResult = await run<RankOutput>(rankByTool, rank);
    assert.doesNotMatch(
      JSON.stringify(modelOutput(rankByTool, rank, rankResult)),
      /@/,
    );
    const trend = trendOverTimeInput.parse({
      title: "x",
      metric: "cost_usd",
      seriesBy: "user",
    });
    const trendResult = await run<TrendOutput>(trendOverTimeTool, trend);
    assert.doesNotMatch(
      JSON.stringify(modelOutput(trendOverTimeTool, trend, trendResult)),
      /@/,
    );
  });
});
