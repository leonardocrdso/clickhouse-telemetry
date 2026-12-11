import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { getClient } from "../lib/clickhouse/client.ts";
import { describeSchema as describeSchemaFn } from "../lib/queries/schema.ts";
import type { Tool } from "ai";
import { describeSchemaTool } from "../lib/tools/describe-schema.ts";
import {
  createRunQueryTool,
  type RunQueryOutput,
} from "../lib/tools/run-query.ts";

const TABLES = [
  "events",
  "metrics",
  "metrics_daily",
  "spans",
  "user_first_seen",
];

describe("Telemetry schema as the agent sees it (e2e)", () => {
  after(() => getClient().close());

  const describeSchema = async () => {
    const tool = describeSchemaTool as {
      execute?: Function;
      toModelOutput?: Function;
    };
    const options = { toolCallId: "t", messages: [] };
    const output = (await tool.execute!({}, options)) as Awaited<
      ReturnType<typeof describeSchemaFn>
    >;
    const text = (await tool.toModelOutput!({
      toolCallId: "t",
      input: {},
      output,
    })) as { type: string; value: string };
    return { output, text };
  };

  it("lists the 5 tables with database types and a description for every column", async () => {
    const { output } = await describeSchema();
    assert.deepEqual(output.tables.map((t) => t.name).sort(), TABLES);
    for (const table of output.tables) {
      assert.ok(table.comment, `${table.name} has no description`);
      for (const column of table.columns) {
        assert.ok(column.type, `${table.name}.${column.name} has no type`);
        assert.ok(
          column.comment,
          `${table.name}.${column.name} has no description`,
        );
      }
    }
    const daily = output.tables.find((t) => t.name === "metrics_daily")!;
    assert.equal(daily.columns.find((c) => c.name === "day")?.type, "Date");
  });

  it("the model receives sum()+GROUP BY and toTimeZone rules as compact text", async () => {
    const { text } = await describeSchema();
    assert.equal(text.type, "text");
    assert.match(text.value, /sum\(value\) with GROUP BY/);
    assert.match(text.value, /toTimeZone/);
    assert.match(text.value, /estimate/);
    assert.ok(
      text.value.length < 12_000,
      `schema too large for the model: ${text.value.length}`,
    );
  });

  it("filters by table name", async () => {
    const output = await describeSchemaFn({ tables: ["spans"] });
    assert.deepEqual(
      output.tables.map((t) => t.name),
      ["spans"],
    );
  });

  it("an unknown column in the model's SQL comes back with the real column names", async () => {
    const mcp = {
      execute: async () => ({
        isError: true,
        content: [
          {
            type: "text",
            text: "Code: 47. DB::Exception: Unknown expression or function identifier `adjusted_cost`. (UNKNOWN_IDENTIFIER)",
          },
        ],
      }),
    } as unknown as Tool;
    const tool = createRunQueryTool(mcp);
    const output = (await tool.execute!(
      {
        title: "x",
        query: "SELECT avg(adjusted_cost) FROM metrics_daily",
        chart: { type: "table", x: "a", y: ["b"] },
      },
      { toolCallId: "t", messages: [] } as never,
    )) as RunQueryOutput;

    assert.equal(output.ok, false);
    assert.ok(!output.ok && output.hint?.includes("metrics_daily("));
    assert.ok(!output.ok && output.hint?.includes("metric_name"));
  });
});
