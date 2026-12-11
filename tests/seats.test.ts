import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifySeat,
  seatSavings,
  type SeatClass,
  type SeatType,
} from "../lib/seats.ts";

const classify = (
  hours: number,
  costUsd: number,
  seatType: SeatType,
  days = 30,
  usedAi?: boolean,
) => classifySeat({ hours, costUsd, seatType, days, usedAi });

describe("classifySeat", () => {
  it("0 h without prompts is inactive", () => {
    assert.equal(classify(0, 0, "standard"), "inactive");
    assert.equal(classify(0, 0, "premium"), "inactive");
  });

  it("0 h but prompts on lad-code is not inactive", () => {
    assert.equal(classify(0, 0, "standard", 30, true), "low");
  });

  it("below lowUsageHours is low", () => {
    assert.equal(classify(4.9, 500, "premium"), "low");
    assert.equal(classify(5, 0, "standard"), "ok");
  });

  it("premium below hours and cost thresholds is downgrade", () => {
    assert.equal(classify(10, 50, "premium"), "downgrade");
  });

  it("premium above either threshold is ok", () => {
    assert.equal(classify(25, 50, "premium"), "ok");
    assert.equal(classify(10, 150, "premium"), "ok");
  });

  it("unknown seat is never downgrade", () => {
    assert.equal(classify(10, 50, "unknown"), "ok");
  });

  it("standard seat is never downgrade", () => {
    assert.equal(classify(10, 50, "standard"), "ok");
  });

  it("thresholds scale by window days / 30", () => {
    assert.equal(classify(1.2, 0, "standard", 7), "ok");
    assert.equal(classify(1.1, 0, "standard", 7), "low");
    assert.equal(classify(4.6, 20, "premium", 7), "downgrade");
    assert.equal(classify(4.8, 20, "premium", 7), "ok");
    assert.equal(classify(4.6, 24, "premium", 7), "ok");
  });
});

const row = (seatType: SeatType, seatClass: SeatClass) => ({
  seatType,
  class: seatClass,
});

describe("seatSavings", () => {
  const prices = { premiumMonthlyUsd: 150, standardMonthlyUsd: 30 };
  const seats = [
    row("premium", "inactive"),
    row("standard", "low"),
    row("premium", "downgrade"),
    row("unknown", "low"),
    row("premium", "ok"),
  ];

  it("cut costs the seat price, downgrade premium minus standard", () => {
    assert.deepEqual(seatSavings(seats, prices), {
      cut: 3,
      downgrade: 1,
      unknownSeats: 1,
      monthlyUsd: 150 + 30 + 120,
    });
  });

  it("hides the value when prices are null", () => {
    const result = seatSavings(seats, {
      premiumMonthlyUsd: null,
      standardMonthlyUsd: null,
    });
    assert.equal(result.monthlyUsd, null);
    assert.equal(result.cut, 3);
  });

  it("hides the value when only one price is set", () => {
    const result = seatSavings(seats, {
      premiumMonthlyUsd: 150,
      standardMonthlyUsd: null,
    });
    assert.equal(result.monthlyUsd, null);
  });
});
