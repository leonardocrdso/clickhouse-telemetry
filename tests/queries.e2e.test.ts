import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { getClient } from "../lib/clickhouse/client.ts";
import { runQuery } from "../lib/clickhouse/run-query.ts";
import { rankBy } from "../lib/queries/rank.ts";
import { compareScatter } from "../lib/queries/scatter.ts";
import { trendOverTime } from "../lib/queries/trend.ts";
import {
  seatReview,
  seatTypes,
  userProfile,
  userSummaries,
} from "../lib/queries/users.ts";

describe("Queries on telemetry.metrics_daily (e2e)", () => {
  after(() => getClient().close());

  it("rank: top users by active_hours, desc and asc", async () => {
    const top = await rankBy({
      dimension: "user",
      metric: "active_hours",
      limit: 10,
    });
    assert.equal(top.rows.length, 10);
    assert.ok(top.rows[0].label.includes("@"));
    assert.equal(typeof top.rows[0].value, "number");
    assert.ok(top.rows[0].value >= top.rows[9].value);
    assert.ok(top.stats.elapsedMs < 2000);

    const bottom = await rankBy({
      dimension: "user",
      metric: "active_hours",
      limit: 10,
      order: "asc",
    });
    assert.equal(bottom.rows.length, 10);
    assert.ok(bottom.rows[0].value <= bottom.rows[9].value);
    assert.ok(bottom.rows[0].value <= top.rows[0].value);
  });

  it("rank: seat_type dimension joins the seat subquery", async () => {
    const result = await rankBy({
      dimension: "seat_type",
      metric: "users",
      filters: { days: 30 },
    });
    const labels = result.rows.map((row) => row.label);
    assert.ok(labels.includes("premium") && labels.includes("standard"));
    assert.ok(result.stats.elapsedMs < 2000);
  });

  it("rank: model dimension drops empty labels; filters work", async () => {
    const result = await rankBy({
      dimension: "model",
      metric: "cost_usd",
      filters: { days: 30, seatType: "premium", source: "claude-code" },
    });
    assert.ok(result.rows.length > 0);
    assert.ok(result.rows.every((row) => row.label !== ""));
  });

  it("trend: weekly series split by seat_type pivots one column per series", async () => {
    const result = await trendOverTime({
      metric: "cost_usd",
      grain: "week",
      seriesBy: "seat_type",
      filters: { days: 60 },
    });
    assert.ok(result.series.length >= 2);
    assert.ok(result.rows.length >= 8);
    assert.match(result.rows[0].period, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(result.stats.elapsedMs < 2000);
  });

  it("trend: daily total without series, monthly grain", async () => {
    const daily = await trendOverTime({
      metric: "active_hours",
      filters: { days: 14 },
    });
    assert.deepEqual(daily.series, ["total"]);
    const monthly = await trendOverTime({
      metric: "users",
      grain: "month",
      filters: { days: 90 },
    });
    assert.ok(monthly.rows.every((row) => row.period.endsWith("-01")));
  });

  it("scatter: one point per person", async () => {
    const result = await compareScatter({ x: "active_hours", y: "cost_usd" });
    const labels = new Set(result.rows.map((row) => row.label));
    assert.equal(labels.size, result.rows.length);
    assert.ok(result.rows.length > 10);
    assert.ok(result.stats.elapsedMs < 2000);
  });

  it("seatTypes maps email to premium|standard within budget", async () => {
    const result = await seatTypes({ days: 30 });
    const entries = Object.entries(result.seats);
    assert.ok(entries.length >= 40 && entries.length <= 100);
    assert.ok(
      entries.every(([, seat]) => seat === "premium" || seat === "standard"),
    );
    assert.ok(result.stats.elapsedMs < 2000);
  });

  it("seatReview includes people without usage as inactive", async () => {
    const review = await seatReview({ days: 30 });
    const inactive = review.rows.filter((row) => row.class === "inactive");
    assert.ok(inactive.length > 0);
    assert.ok(
      inactive.every(
        (row) =>
          row.lastActiveDay === null ||
          /^\d{4}-\d{2}-\d{2}$/.test(row.lastActiveDay),
      ),
    );
    assert.ok(
      review.rows.every((row) =>
        ["premium", "standard", "unknown"].includes(row.seatType),
      ),
    );

    const control = await runQuery<{ inactive: number }>({
      sql: `
SELECT count() AS inactive FROM (
  SELECT user_email FROM user_first_seen GROUP BY user_email
  HAVING user_email NOT IN (
    SELECT user_email FROM metrics_daily
    WHERE day >= toDate(now(), 'America/Sao_Paulo') - 30
      AND metric_name IN ('claude_code.active_time.total', 'lad_code.prompt.count')
      AND value > 0
  )
)`,
    });
    assert.equal(inactive.length, control.rows[0].inactive);
    assert.equal(review.savings.monthlyUsd, null);
  });

  it("userProfile converts last activity to BRT and uses day as is", async () => {
    const [top] = (await userSummaries({ days: 30 })).rows;
    const profile = await userProfile(top.userEmail, 30);
    assert.equal(profile.userEmail, top.userEmail);
    assert.ok(profile.sql.includes("toTimeZone(max(ts), 'America/Sao_Paulo')"));
    assert.ok(!profile.sql.includes("toTimeZone(day"));
    assert.match(profile.lastActiveAt ?? "", /^\d{4}-\d{2}-\d{2} \d{2}:/);
    assert.ok(profile.firstSeenAt);
    assert.ok(profile.hoursByDay.length > 0);
    assert.equal(profile.summary?.userEmail, top.userEmail);
  });
});
