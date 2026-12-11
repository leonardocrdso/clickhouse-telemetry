import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { POST } from "../app/api/drilldown/route.ts";
import { GET } from "../app/api/people/route.ts";
import { getClient } from "../lib/clickhouse/client.ts";
import { loadPeople } from "../lib/privacy/aliases.ts";
import { rankBy } from "../lib/queries/rank.ts";

const post = (body: unknown, site = "same-origin") =>
  POST(
    new Request("http://localhost/api/drilldown", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": site,
      },
      body: JSON.stringify(body),
    }),
  );

describe("/api/drilldown and /api/people: chart click without an LLM (e2e)", () => {
  after(() => getClient().close());

  it("clicking a model returns the people who used it, with the window summary", async () => {
    const models = await rankBy({
      dimension: "model",
      metric: "cost_usd",
      limit: 1,
    });
    const model = models.rows[0]!.label;
    const response = await post({ kind: "users", filters: { model } });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.kind, "users");
    assert.ok(body.rows.length > 0);
    assert.ok(body.rows[0].userEmail.includes("@"));
    assert.equal(typeof body.rows[0].hours, "number");
    assert.equal(body.params.model, model);
    assert.ok(body.stats.elapsedMs >= 0, "includes the stats for the footer");
  });

  it("clicking a person returns the profile, by alias or by e-mail", async () => {
    const { all } = await loadPeople();
    const top = await rankBy({ dimension: "user", metric: "active_hours" });
    const email = top.rows[0]!.label;
    const alias = all.find((person) => person.email === email)!.alias;

    for (const user of [alias, email]) {
      const response = await post({ kind: "user", user });
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.kind, "user");
      assert.equal(body.userEmail, email);
      assert.ok(Array.isArray(body.hoursByDay));
    }
  });

  it("a users list accepts an alias in the user filter", async () => {
    const { all } = await loadPeople();
    const { alias, email } = all[0]!;
    const body = await (
      await post({ kind: "users", filters: { user: alias, days: 90 } })
    ).json();
    assert.ok(
      body.rows.every((row: { userEmail: string }) => row.userEmail === email),
    );
  });

  it("unknown person is 404; invalid payload is 400; cross-origin is 403", async () => {
    assert.equal(
      (await post({ kind: "user", user: "u-00000000" })).status,
      404,
    );
    assert.equal((await post({ kind: "drop-table" })).status, 400);
    assert.equal(
      (await post({ kind: "user", user: "u-00000000" }, "cross-site")).status,
      403,
    );
  });

  it("/api/people maps aliases to e-mails, same-origin only", async () => {
    const response = await GET(
      new Request("http://localhost/api/people", {
        headers: { "sec-fetch-site": "same-origin" },
      }),
    );
    const map = (await response.json()) as Record<string, string>;
    assert.equal(response.status, 200);
    const [[alias, email]] = Object.entries(map);
    assert.match(alias!, /^u-[0-9a-f]{8}$/);
    assert.ok(email!.includes("@"));

    const crossOrigin = await GET(
      new Request("http://localhost/api/people", {
        headers: { "sec-fetch-site": "cross-site" },
      }),
    );
    assert.equal(crossOrigin.status, 403);
  });
});
