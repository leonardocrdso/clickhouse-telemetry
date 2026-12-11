import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  drilldownFor,
  guessDrilldownBy,
  heatmapGrid,
  radarData,
  resolveChart,
  splitAxes,
} from "../components/tools/sql/chart-spec.ts";
import { recentClicks } from "../lib/agent/ui-context.ts";
import { runQueryInput, type SqlChart } from "../lib/tools/run-query.ts";

const months = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1,
  hours: 1000 + i * 50,
  ratio: 0.7 + i / 100,
}));
const columns = ["month", "hours", "ratio"];
const chart = (overrides: Partial<SqlChart>): SqlChart => ({
  type: "bar",
  x: "month",
  y: ["hours"],
  ...overrides,
});

describe("free-SQL charts (no LLM, no database)", () => {
  describe("run_query input never fails because of the chart", () => {
    // the bug from QA: 4 y columns used to reject the whole call (max 3)
    it("accepts many y columns and falls back on unknown values", () => {
      const parsed = runQueryInput.parse({
        title: "Top people of the month",
        query: "SELECT 1",
        chart: {
          type: "spaghetti",
          x: "user_email",
          y: ["hours", "cost", "tokens", "sessions"],
          drilldown: { by: "nonsense", filters: { seatType: "gold" } },
        },
      });
      assert.equal(parsed.chart.type, "table");
      assert.equal(parsed.chart.y.length, 4);
      assert.equal(parsed.chart.drilldown?.by, "none");
      assert.equal(parsed.chart.drilldown?.filters, undefined);
    });
  });

  describe("resolveChart degrades to the closest drawable chart", () => {
    it("keeps a valid chart and drops non-numeric measures", () => {
      const spec = resolveChart(
        chart({ y: ["hours", "month_name"] }),
        columns,
        months,
      );
      assert.deepEqual(spec?.y, ["hours"]);
    });

    it("pie with many slices -> treemap; heatmap without series -> bar", () => {
      assert.equal(
        resolveChart(chart({ type: "pie" }), columns, months)?.type,
        "treemap",
      );
      assert.equal(
        resolveChart(chart({ type: "heatmap" }), columns, months)?.type,
        "bar",
      );
    });

    it("combo needs 2 measures, bubble needs a size, radar needs 3 measures", () => {
      assert.equal(
        resolveChart(chart({ type: "combo" }), columns, months)?.type,
        "bar",
      );
      assert.equal(
        resolveChart(
          chart({ type: "bubble", x: "hours", y: ["ratio"] }),
          columns,
          months,
        )?.type,
        "scatter",
      );
      assert.equal(
        resolveChart(
          chart({ type: "radar", y: ["hours", "ratio"] }),
          columns,
          months,
        )?.type,
        "bar",
      );
    });

    it("kpi shows up to 4 rows of headline numbers", () => {
      const one = [{ avg_achievements: 31.2, games: 12000 }];
      const spec = resolveChart(
        chart({ type: "kpi", x: "label", y: [] as unknown as [string] }),
        ["avg_achievements", "games"],
        one,
      );
      assert.equal(spec?.type, "kpi");
      assert.deepEqual(spec?.y, ["avg_achievements", "games"]);
      assert.equal(
        resolveChart(chart({ type: "kpi" }), columns, months),
        undefined,
      );
    });

    it("table or missing columns -> no chart (the table opens)", () => {
      assert.equal(
        resolveChart(chart({ type: "table" }), columns, months),
        undefined,
      );
      assert.equal(
        resolveChart(chart({ x: "nope" }), columns, months),
        undefined,
      );
    });
  });

  it("puts a 0-1 rating on a second axis next to counts in the thousands", () => {
    assert.deepEqual(splitAxes(months, ["hours", "ratio"]), {
      left: ["hours"],
      right: ["ratio"],
    });
    assert.deepEqual(splitAxes(months, ["hours"]), {
      left: ["hours"],
      right: [],
    });
    assert.deepEqual(splitAxes(months, ["hours", "ratio"], true), {
      left: ["hours"],
      right: ["ratio"],
    });
  });

  it("builds heatmap cells and normalized radar axes", () => {
    const rows = [
      { genre: "RPG", year: 2020, rating: 0.8 },
      { genre: "RPG", year: 2021, rating: 0.7 },
      { genre: "Indie", year: 2020, rating: 0.6 },
    ];
    const grid = heatmapGrid(rows, "year", "genre", "rating");
    assert.deepEqual(grid.xs, ["2020", "2021"]);
    assert.equal(grid.value("2021", "RPG"), 0.7);
    assert.equal(grid.value("2021", "Indie"), undefined);

    const radar = radarData(
      [
        { group: "veteran", rating: 0.8, revenue: 1000 },
        { group: "newcomer", rating: 0.4, revenue: 500 },
      ],
      "group",
      ["rating", "revenue"],
    );
    assert.deepEqual(radar.items, ["veteran", "newcomer"]);
    assert.deepEqual(radar.data[0], {
      measure: "rating",
      veteran: 100,
      newcomer: 50,
    });
  });

  describe("a click becomes a drill-down without the LLM (AC-015)", () => {
    it("by user opens the profile; a user_email column is guessed as user", () => {
      assert.deepEqual(
        drilldownFor(chart({ x: "who", drilldown: { by: "user" } }), {
          who: "u-1a2b3c4d",
        }),
        { kind: "user", user: "u-1a2b3c4d" },
      );
      assert.deepEqual(
        drilldownFor(chart({ x: "user_email" }), { user_email: "u-1a2b3c4d" }),
        { kind: "user", user: "u-1a2b3c4d" },
      );
    });

    it("day, model and seat_type open the filtered people list", () => {
      assert.deepEqual(
        drilldownFor(
          chart({
            x: "day",
            drilldown: { by: "day", filters: { source: "claude-code" } },
          }),
          { day: "2026-12-10" },
        ),
        {
          kind: "users",
          filters: { source: "claude-code", day: "2026-12-10" },
        },
      );
      assert.deepEqual(
        drilldownFor(chart({ x: "m", drilldown: { by: "model" } }), {
          m: "claude-haiku-5-5",
        }),
        { kind: "users", filters: { model: "claude-haiku-5-5" } },
      );
      assert.deepEqual(
        drilldownFor(chart({ x: "s", drilldown: { by: "seat_type" } }), {
          s: "premium",
        }),
        { kind: "users", filters: { seatType: "premium" } },
      );
    });

    it("guesses from column names in en/pt/es when the model gave no hint", () => {
      assert.equal(guessDrilldownBy("user_email"), "user");
      assert.equal(guessDrilldownBy("pessoa"), "user");
      assert.equal(guessDrilldownBy("modelo"), "model");
      assert.equal(guessDrilldownBy("dia"), "day");
      assert.equal(guessDrilldownBy("seat_type"), "seat_type");
      assert.equal(guessDrilldownBy("fonte"), "source");
      assert.equal(guessDrilldownBy("avg_cost"), "none");
    });

    it("a stacked segment narrows by both axes; invalid values have no mapping", () => {
      assert.deepEqual(
        drilldownFor(chart({ x: "day", series: "model" }), {
          day: "2026-12-10",
          model: "claude-haiku-5-5",
        }),
        {
          kind: "users",
          filters: { day: "2026-12-10", model: "claude-haiku-5-5" },
        },
      );
      assert.equal(
        drilldownFor(chart({ x: "bucket" }), { bucket: "veteran" }),
        undefined,
      );
      assert.equal(
        drilldownFor(chart({ x: "day", drilldown: { by: "day" } }), {
          day: "yesterday",
        }),
        undefined,
      );
      assert.equal(
        drilldownFor(chart({ x: "s", drilldown: { by: "seat_type" } }), {
          s: "gold",
        }),
        undefined,
      );
    });
  });

  it("only valid clicks from messages in the thread reach the model", () => {
    const clicks = recentClicks(
      [
        {
          messageId: "a",
          label: "Top people · premium",
          people: ["u-1a2b3c4d"],
        },
        { messageId: "other-thread", label: "x" },
        { messageId: "a", label: 42 },
        { messageId: "a", label: "y".repeat(500) },
      ],
      new Set(["a"]),
    );
    // the malformed entry is dropped alone; a long label is trimmed, not rejected
    assert.equal(clicks.length, 2);
    assert.deepEqual(clicks[0], {
      label: "Top people · premium",
      people: ["u-1a2b3c4d"],
    });
    assert.equal(clicks[1]!.label.length, 200);
    assert.deepEqual(recentClicks("garbage", new Set(["a"])), []);
  });

  describe("code review fixes", () => {
    it("a measure with NULLs still plots (and the heatmap leaves the cell empty)", () => {
      const rows = [
        { genre: "RPG", year: 2020, rating: 0.8 },
        { genre: "RPG", year: 2021, rating: null },
      ];
      const spec = resolveChart(
        chart({ type: "heatmap", x: "year", series: "genre", y: ["rating"] }),
        ["genre", "year", "rating"],
        rows,
      );
      assert.equal(spec?.type, "heatmap");
      const grid = heatmapGrid(rows, "year", "genre", "rating");
      assert.equal(grid.value("2021", "RPG"), undefined);
      assert.equal(grid.min, 0.8);
    });

    it("a bare name column is not guessed as anything", () => {
      assert.equal(guessDrilldownBy("name"), "none");
      assert.equal(
        drilldownFor(chart({ x: "name" }), { name: "Valve" }),
        undefined,
      );
    });
  });
});
