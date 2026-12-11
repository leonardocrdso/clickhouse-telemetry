import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Tool } from "ai";
import { aliasFor, buildPeople } from "../lib/privacy/aliases.ts";
import {
  cleanError,
  createRunQueryTool,
  runQueryInput,
  type RunQueryOutput,
} from "../lib/tools/run-query.ts";

Object.assign(process.env, {
  ANTHROPIC_API_KEY: "test-key",
  CLICKHOUSE_URL: "http://localhost:8123",
  CLICKHOUSE_USER: "test",
  CLICKHOUSE_PASSWORD: "test",
  PSEUDONYM_SECRET: "fixed-test-secret",
});

const MARIA = "maria.silva@example.com";
const people = buildPeople([MARIA]);
const loadPeople = async () => people;
const newTool = (
  mcp: { tool: Tool },
  state: { failures: number } = { failures: 0 },
) => createRunQueryTool(mcp.tool, state, loadPeople);

// Fake MCP: returns the same shape as mcp-clickhouse ({columns, rows} as JSON text)
const fakeMcp = (
  respond: (query: string) => { isError?: boolean; text: string },
) => {
  const calls: unknown[] = [];
  const tool = {
    execute: async (input: { query: string }) => {
      calls.push(input);
      const { isError, text } = respond(input.query);
      return {
        isError,
        content: [{ type: "text", text }],
        structuredContent: { result: text },
      };
    },
  } as unknown as Tool;
  return { tool, calls };
};

const options = { toolCallId: "t", messages: [] };
const chart = {
  type: "horizontal-bar" as const,
  x: "user_email",
  y: ["hours"],
};
const run = (tool: ReturnType<typeof createRunQueryTool>, query: string) =>
  tool.execute!(
    { title: "Hours", query, chart },
    options as never,
  ) as Promise<RunQueryOutput>;

describe("run_query: SQL via MCP with a chart picked by the model (no LLM)", () => {
  it("requires title and a chart; an unknown chart type falls back to a table", () => {
    assert.equal(runQueryInput.safeParse({ query: "SELECT 1" }).success, false);
    // a bad presentation hint must not throw away a good query
    const parsed = runQueryInput.safeParse({
      title: "t",
      query: "SELECT 1",
      chart: { type: "donut", x: "a", y: ["b"] },
    });
    assert.equal(parsed.success, true);
    assert.equal(parsed.data?.chart.type, "table");
    assert.equal(
      runQueryInput.safeParse({ title: "t", query: "SELECT 1", chart }).success,
      true,
    );
  });

  it("sends only the SQL to the MCP and returns rows + title + chart to the UI", async () => {
    const mcp = fakeMcp(() => ({
      text: JSON.stringify({
        columns: ["user_email", "hours"],
        rows: [["a@x.com", 12.5]],
      }),
    }));
    const output = await run(
      newTool(mcp),
      "SELECT user_email, hours FROM metrics_daily",
    );

    assert.deepEqual(mcp.calls, [
      { query: "SELECT user_email, hours FROM metrics_daily" },
    ]);
    assert.equal(output.ok, true);
    assert.equal(output.title, "Hours");
    assert.deepEqual(output.chart, chart);
    assert.deepEqual(output.ok && output.rows, [["a@x.com", 12.5]]);
  });

  it("reads NaN/Infinity from the MCP as null instead of failing the query", async () => {
    // Python's json writes avgIf over an empty group as a bare NaN token
    const mcp = fakeMcp(() => ({
      text: '{"columns": ["group", "avg", "max"], "rows": [["Base only", 12.5, Infinity], ["Has edition", NaN, -Infinity]]}',
    }));
    const output = await run(newTool(mcp), "SELECT 1");
    assert.equal(output.ok, true);
    assert.deepEqual(output.ok && output.rows, [
      ["Base only", 12.5, null],
      ["Has edition", null, null],
    ]);
  });

  it("keeps NaN inside text values untouched", async () => {
    const mcp = fakeMcp(() => ({
      text: '{"columns": ["name"], "rows": [["NaN Hunter, Infinity Edition"]]}',
    }));
    const output = await run(newTool(mcp), "SELECT 1");
    assert.deepEqual(output.ok && output.rows, [
      ["NaN Hunter, Infinity Edition"],
    ]);
  });

  it("counts failures and tells the model to give up after the limit", async () => {
    const mcp = fakeMcp(() => ({
      isError: true,
      text: "Code: 47. Unknown identifier ownres",
    }));
    const tool = newTool(mcp);

    for (const attempt of [1, 2, 3]) {
      const output = await run(tool, "SELECT ownres FROM metrics_daily");
      assert.equal(output.ok, false);
      assert.equal(output.attempt, attempt);
      assert.match(!output.ok ? output.error : "", /ownres/);
    }
    const gaveUp = await run(tool, "SELECT 1");
    assert.equal(!gaveUp.ok && gaveUp.gaveUp, true);
    assert.equal(
      mcp.calls.length,
      3,
      "the 4th attempt never reaches the database",
    );
  });

  it("strips host and version from the error before showing it and sending it to the model", () => {
    const raw =
      "Code: 47. DB::Exception: Unknown identifier `publisher`. Maybe you meant: ['publishers']. (UNKNOWN_IDENTIFIER) (version 26.6.1.2455 (official build)) (for url https://abc123.eastus2.azure.clickhouse.cloud:8443)";
    const cleaned = cleanError(raw);
    assert.match(cleaned, /Maybe you meant: \['publishers'\]/);
    assert.doesNotMatch(cleaned, /clickhouse\.cloud|abc123|version 26/);
  });

  describe("privacy", () => {
    const toModel = (output: RunQueryOutput) =>
      JSON.stringify(
        newTool({ tool: {} as Tool }).toModelOutput!({
          toolCallId: "t",
          input: {},
          output,
        } as never),
      );

    it("swaps the alias for the e-mail only on the way to ClickHouse (AC-007)", async () => {
      const alias = aliasFor(MARIA);
      const mcp = fakeMcp(() => ({
        text: JSON.stringify({
          columns: ["user_email", "hours"],
          rows: [[MARIA, 3.5]],
        }),
      }));
      const output = await run(
        newTool(mcp),
        `SELECT user_email, hours FROM metrics_daily WHERE user_email = '${alias}'`,
      );

      assert.deepEqual(mcp.calls, [
        {
          query: `SELECT user_email, hours FROM metrics_daily WHERE user_email = '${MARIA}'`,
        },
      ]);
      assert.deepEqual(output.ok && output.rows, [[MARIA, 3.5]]);
      const json = toModel(output);
      assert.doesNotMatch(json, /@/);
      assert.ok(json.includes(alias));
    });

    it("an unknown alias fails as a counted error and never reaches the MCP", async () => {
      const mcp = fakeMcp(() => ({ text: "{}" }));
      const state = { failures: 0 };
      const output = await run(
        newTool(mcp, state),
        "SELECT 1 WHERE user_email = 'u-00000000'",
      );
      assert.equal(output.ok, false);
      assert.match(
        !output.ok ? output.error : "",
        /pessoa não encontrada: u-00000000/,
      );
      assert.equal(mcp.calls.length, 0);
      assert.equal(state.failures, 1);
    });

    it("refuses forbidden fields before executing and counts a failure (AC-008)", async () => {
      const mcp = fakeMcp(() => ({ text: "{}" }));
      const state = { failures: 0 };
      const tool = newTool(mcp, state);
      for (const query of [
        "SELECT attributes['workspace.host_paths'] FROM metrics",
        "SELECT attributes['error'] FROM events",
      ]) {
        const output = await run(tool, query);
        assert.equal(output.ok, false);
        assert.match(toModel(output), /campo bloqueado por privacidade/);
      }
      assert.equal(mcp.calls.length, 0);
      assert.equal(state.failures, 2);
    });

    it("drops forbidden columns, keys and paths from what the model sees (AC-008)", async () => {
      const mcp = fakeMcp(() => ({
        text: JSON.stringify({
          columns: ["user_email", "error", "attributes", "note"],
          rows: [
            [
              MARIA,
              "boom",
              { "workspace.host_paths": "/x", ok: 1 },
              "C:\\Users\\fulano\\a",
            ],
          ],
        }),
      }));
      const output = await run(newTool(mcp), "SELECT * FROM events");
      assert.equal(output.ok, true);
      const json = toModel(output);
      assert.doesNotMatch(json, /@|boom|host_paths|fulano|"error"/);
      assert.match(json, /"ok":1/);
    });

    it("sanitizes ClickHouse errors that echo an e-mail", async () => {
      const mcp = fakeMcp(() => ({
        isError: true,
        text: `Code: 62. Syntax error near ${MARIA}`,
      }));
      const output = await run(newTool(mcp), "SELECT 1 FROM nope");
      assert.match(!output.ok ? output.error : "", /@/);
      assert.doesNotMatch(toModel(output), /@/);
    });
  });
});
