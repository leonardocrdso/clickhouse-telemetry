import assert from "node:assert/strict";
import { describe, it } from "node:test";

Object.assign(process.env, {
  ANTHROPIC_API_KEY: "test-key",
  CLICKHOUSE_URL: "http://localhost:8123",
  CLICKHOUSE_USER: "test",
  CLICKHOUSE_PASSWORD: "test",
  PSEUDONYM_SECRET: "fixed-test-secret",
});

const { buildPeople } = await import("../lib/privacy/aliases.ts");
const { createRankByTool, rankByInput } =
  await import("../lib/tools/rank-by.ts");
const { createTrendOverTimeTool, trendOverTimeInput } =
  await import("../lib/tools/trend-over-time.ts");
const { createCompareScatterTool, compareScatterInput } =
  await import("../lib/tools/compare-scatter.ts");
const { createShowUserTool } = await import("../lib/tools/show-user.ts");

const people = buildPeople(["maria@x.com"]);
const loadPeople = async () => people;
const options = { toolCallId: "t", messages: [] } as never;
const UNKNOWN = "u-00000000";

type Executable = { execute?: (input: never, options: never) => unknown };
const execute = (tool: Executable, input: unknown) =>
  Promise.resolve(tool.execute!(input as never, options));

describe("tools resolve aliases before touching the database", () => {
  const notFound = /pessoa não encontrada: u-00000000/;

  it("rank_by, trend_over_time and compare_scatter reject an unknown user filter", async () => {
    const filters = { user: UNKNOWN };
    await assert.rejects(
      execute(
        createRankByTool(loadPeople),
        rankByInput.parse({
          title: "t",
          dimension: "model",
          metric: "cost_usd",
          filters,
        }),
      ),
      notFound,
    );
    await assert.rejects(
      execute(
        createTrendOverTimeTool(loadPeople),
        trendOverTimeInput.parse({ title: "t", metric: "cost_usd", filters }),
      ),
      notFound,
    );
    await assert.rejects(
      execute(
        createCompareScatterTool(loadPeople),
        compareScatterInput.parse({
          title: "t",
          x: "active_hours",
          y: "cost_usd",
          filters,
        }),
      ),
      notFound,
    );
  });

  it("show_user rejects an unknown alias", async () => {
    await assert.rejects(
      execute(createShowUserTool(loadPeople), { title: "t", user: UNKNOWN }),
      notFound,
    );
  });

  it("a plain e-mail is not accepted as an alias", async () => {
    await assert.rejects(
      execute(createShowUserTool(loadPeople), {
        title: "t",
        user: "maria@x.com",
      }),
      /pessoa não encontrada: maria@x.com/,
    );
  });
});

describe("zod validation", () => {
  it("rejects a metric or dimension outside the catalog", () => {
    assert.equal(
      rankByInput.safeParse({
        title: "x",
        dimension: "genre",
        metric: "cost_usd",
      }).success,
      false,
    );
    assert.equal(
      rankByInput.safeParse({ title: "x", dimension: "user", metric: "profit" })
        .success,
      false,
    );
  });

  it("applies defaults and rejects scatter with equal axes", () => {
    const parsed = rankByInput.parse({
      title: "x",
      dimension: "user",
      metric: "active_hours",
    });
    assert.equal(parsed.order, "desc");
    assert.equal(parsed.limit, 10);
    assert.equal(parsed.variant, "bar");
    assert.equal(
      compareScatterInput.safeParse({ title: "x", x: "tokens", y: "tokens" })
        .success,
      false,
    );
    assert.equal(
      compareScatterInput.safeParse({ title: "x", x: "users", y: "tokens" })
        .success,
      false,
    );
  });
});
