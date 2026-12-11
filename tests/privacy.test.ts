import assert from "node:assert/strict";
import { describe, it } from "node:test";

Object.assign(process.env, {
  ANTHROPIC_API_KEY: "test-key",
  CLICKHOUSE_URL: "http://localhost:8123",
  CLICKHOUSE_USER: "test",
  CLICKHOUSE_PASSWORD: "test",
  PSEUDONYM_SECRET: "fixed-test-secret",
});

const { aliasFor, buildPeople } = await import("../lib/privacy/aliases.ts");
const { aliasesToEmails, blockedField, forModel, forModelTable } =
  await import("../lib/privacy/for-model.ts");

describe("aliases", () => {
  it("is deterministic, case-insensitive and distinct per person", () => {
    const a = aliasFor("a@x.com");
    assert.match(a, /^u-[0-9a-f]{8}$/);
    assert.equal(aliasFor("A@X.com"), a);
    assert.equal(aliasFor("a@x.com"), a);
    assert.notEqual(aliasFor("b@x.com"), a);
  });

  it("depends on the secret", () => {
    assert.notEqual(aliasFor("a@x.com", "other"), aliasFor("a@x.com"));
  });

  it("throws when two emails share an alias", () => {
    assert.throws(
      () => buildPeople(["a@x.com", "b@x.com"], () => "u-00000000"),
      /collision/i,
    );
  });

  it("resolves alias to email and lists everyone", () => {
    const people = buildPeople(["a@x.com", "B@x.com"]);
    assert.equal(people.emailOf(aliasFor("b@x.com")), "b@x.com");
    assert.equal(people.emailOf("u-ffffffff"), undefined);
    assert.equal(people.all.length, 2);
  });
});

describe("forModel", () => {
  const input = {
    title: "Maria maria.silva@x.com",
    list: ["joao@x.com", 3],
    attributes: {
      "workspace.host_paths": "C:\\Users\\maria.silva\\repo",
      error: "boom",
      "user.email": "joao@x.com",
      cwd: "C:\\Users\\maria.silva\\repo",
      other: "/home/joao/x",
      count: 7,
    },
  };

  it("replaces emails, drops blocked keys and masks paths", () => {
    const output = forModel(input) as typeof input;
    const json = JSON.stringify(output);
    assert.ok(!json.includes("@"));
    assert.ok(!json.includes("host_paths"));
    assert.ok(!json.includes("Users\\"));
    assert.ok(!json.includes("/home/joao"));
    assert.ok(!Object.hasOwn(output.attributes, "error"));
    assert.equal(output.attributes.cwd, "<path>");
    assert.equal(output.attributes.count, 7);
    assert.equal(output.list[1], 3);
    assert.equal(output.attributes["user.email"], aliasFor("joao@x.com"));
    assert.equal(output.title, `Maria ${aliasFor("maria.silva@x.com")}`);
  });

  it("removes blocked columns with their values from tabular results", () => {
    const table = forModelTable({
      columns: ["user_email", "error", "n"],
      rows: [["a@x.com", "boom", 1]],
    });
    assert.deepEqual(table, {
      columns: ["user_email", "n"],
      rows: [[aliasFor("a@x.com"), 1]],
    });
  });
});

describe("sql guards", () => {
  it("refuses forbidden fields", () => {
    assert.ok(
      blockedField("SELECT attributes['workspace.host_paths'] FROM events"),
    );
    assert.ok(blockedField("SELECT attributes[ 'error' ] FROM events"));
    assert.ok(!blockedField("SELECT count() FROM events"));
  });

  it("turns aliases into emails and rejects unknown ones", () => {
    const people = buildPeople(["a@x.com"]);
    const alias = aliasFor("a@x.com");
    assert.equal(
      aliasesToEmails(`WHERE user_email = '${alias}'`, people),
      "WHERE user_email = 'a@x.com'",
    );
    assert.throws(
      () => aliasesToEmails("WHERE user_email = 'u-ffffffff'", people),
      /pessoa não encontrada/,
    );
  });
});
