import assert from "node:assert/strict";
import { describe, it } from "node:test";

Object.assign(process.env, {
  ANTHROPIC_API_KEY: "test-key",
  CLICKHOUSE_URL: "http://localhost:8123",
  CLICKHOUSE_USER: "test",
  CLICKHOUSE_PASSWORD: "test",
  PSEUDONYM_SECRET: "fixed-test-secret",
});

const { aliasFor } = await import("../lib/privacy/aliases.ts");
const { rankByTool } = await import("../lib/tools/rank-by.ts");
const { trendOverTimeTool } = await import("../lib/tools/trend-over-time.ts");
const { compareScatterTool } = await import("../lib/tools/compare-scatter.ts");
const { showUserTool } = await import("../lib/tools/show-user.ts");
const { seatReviewTool } = await import("../lib/tools/seat-review.ts");

const MARIA = "maria.silva@example.com";
const JOAO = "joao@example.com";
const stats = { elapsedMs: 12, readRows: 100, readBytes: 1000 };
const params = {};

type Summarizer = {
  toModelOutput?: (options: never) => unknown;
};
const modelJson = (tool: Summarizer, output: unknown): string =>
  JSON.stringify(
    tool.toModelOutput!({ toolCallId: "t", input: {}, output } as never),
  );

const assertSanitized = (json: string) => {
  assert.doesNotMatch(json, /@/);
  assert.ok(json.includes(aliasFor(MARIA)), "alias of Maria is present");
};

describe("toModelOutput never lets an e-mail reach the model (AC-005)", () => {
  it("rank_by", () => {
    assertSanitized(
      modelJson(rankByTool, {
        title: `Top ${MARIA}`,
        rows: [{ label: MARIA, value: 10 }],
        stats,
        sql: "",
        params,
      }),
    );
  });

  it("trend_over_time: series names and keys", () => {
    const json = modelJson(trendOverTimeTool, {
      title: "t",
      series: [MARIA, JOAO],
      rows: [{ period: "2026-12-01", [MARIA]: 1, [JOAO]: 2 }],
      stats,
      sql: "",
      params,
    });
    assertSanitized(json);
    assert.ok(json.includes(aliasFor(JOAO)));
  });

  it("compare_scatter", () => {
    const json = modelJson(compareScatterTool, {
      title: "t",
      rows: [{ label: MARIA, x: 1, y: 3, size: 5 }],
      stats,
      sql: "",
      params,
    });
    assert.doesNotMatch(json, /@/);
    assert.match(json, /"avgX":1/);
  });

  it("show_user: summary, forbidden keys and paths", () => {
    const json = modelJson(showUserTool, {
      title: `Perfil de ${MARIA}`,
      userEmail: MARIA,
      days: 30,
      seatType: "premium",
      firstSeenAt: "2026-01-01 10:00:00",
      lastActiveAt: "2026-12-10 09:00:00",
      summary: null,
      hoursByDay: [],
      costByModel: [{ model: "claude-haiku-5-5", costUsd: 3.2 }],
      sql: "",
    });
    assertSanitized(json);
    assert.match(json, /estimate/i);
  });

  it("seat_review: candidates, and no-price warning (AC-013)", () => {
    const rows = [
      {
        userEmail: MARIA,
        seatType: "premium",
        hours: 0,
        costUsd: 0,
        activeDays: 0,
        lastActiveDay: null,
        class: "inactive",
      },
      {
        userEmail: JOAO,
        seatType: "standard",
        hours: 50,
        costUsd: 300,
        activeDays: 20,
        lastActiveDay: "2026-12-10",
        class: "ok",
      },
    ];
    const json = modelJson(seatReviewTool, {
      title: "Assentos",
      days: 30,
      rows,
      savings: { cut: 1, downgrade: 0, unknownSeats: 0, monthlyUsd: null },
      stats,
      sql: "",
    });
    assertSanitized(json);
    assert.match(json, /not configured/);
    assert.match(json, /not an invoice/);
    assert.ok(!json.includes(aliasFor(JOAO)), "ok people are not candidates");
  });
});
