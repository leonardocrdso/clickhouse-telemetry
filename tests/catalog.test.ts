import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { config } from "../config.ts";
import {
  ACTIVE_METRIC,
  DIMENSIONS,
  METRICS,
  PROMPT_METRIC,
  metricKeys,
} from "../lib/queries/catalog.ts";
import { buildWhere, filtersSchema } from "../lib/queries/filters.ts";

describe("catalog", () => {
  it("hours come only from claude_code.active_time.total", () => {
    assert.ok(METRICS.active_hours.sql.includes(ACTIVE_METRIC));
    assert.ok(!METRICS.active_hours.sql.includes("lad_code"));
  });

  it("presence counts claude-code time or lad-code prompts", () => {
    for (const metric of ["active_days", "users"] as const) {
      assert.ok(METRICS[metric].sql.includes(ACTIVE_METRIC));
      assert.ok(METRICS[metric].sql.includes(PROMPT_METRIC));
    }
  });

  it("exposes the closed vocabulary", () => {
    assert.deepEqual(Object.keys(DIMENSIONS), [
      "user",
      "model",
      "source",
      "seat_type",
    ]);
    assert.equal(metricKeys.length, 9);
  });
});

describe("buildWhere", () => {
  it("defaults to the configured window with a typed parameter", () => {
    const { where, params } = buildWhere();
    assert.match(where, /day >= .* - \{days:UInt16\}/);
    assert.deepEqual(params, { days: config.usage.defaultWindowDays });
  });

  it("a single day replaces the window", () => {
    const { where, params } = buildWhere({ day: "2026-12-01", days: 7 });
    assert.ok(where.includes("day = {day:Date}"));
    assert.ok(!where.includes("{days:UInt16}"));
    assert.deepEqual(params, { day: "2026-12-01" });
  });

  it("source, model and user go as parameters, never in the SQL", () => {
    const { where, params } = buildWhere({
      source: "lad-code",
      model: "claude-x",
      user: "a@b.com",
    });
    for (const value of ["lad-code", "claude-x", "a@b.com"]) {
      assert.ok(!where.includes(value));
    }
    assert.equal(params.source, "lad-code");
    assert.equal(params.model, "claude-x");
    assert.equal(params.user, "a@b.com");
  });

  it("seatType premium|standard uses the D-15 subquery with a parameter", () => {
    const { where, params } = buildWhere({ seatType: "premium" });
    assert.ok(where.includes("argMaxIf(attributes['anthropic.seat_type']"));
    assert.ok(where.includes("seat_type = {seatType:String}"));
    assert.equal(params.seatType, "premium");
  });

  it("seatType unknown excludes everyone with a known seat", () => {
    const { where, params } = buildWhere({ seatType: "unknown" });
    assert.ok(where.includes("user_email NOT IN"));
    assert.ok(!("seatType" in params));
  });
});

describe("filtersSchema", () => {
  it("rejects windows above maxWindowDays and malformed days", () => {
    assert.equal(
      filtersSchema.safeParse({ days: config.usage.maxWindowDays + 1 }).success,
      false,
    );
    assert.equal(filtersSchema.safeParse({ days: 0 }).success, false);
    assert.equal(filtersSchema.safeParse({ day: "01/12/2026" }).success, false);
    assert.equal(filtersSchema.safeParse({ seatType: "gold" }).success, false);
  });

  it("accepts a full valid filter", () => {
    const parsed = filtersSchema.safeParse({
      days: 395,
      day: "2026-12-01",
      source: "claude-code",
      model: "m",
      user: "u-1a2b3c4d",
      seatType: "unknown",
    });
    assert.equal(parsed.success, true);
  });
});
