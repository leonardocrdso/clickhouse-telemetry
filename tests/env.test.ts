import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { parseEnv } from "../lib/env.ts";

const valid = {
  ANTHROPIC_API_KEY: `test-${randomUUID()}`,
  CLICKHOUSE_URL: "http://clickhouse.interno:8123/",
  CLICKHOUSE_USER: "usuario_leitura",
  CLICKHOUSE_PASSWORD: randomUUID(),
  PSEUDONYM_SECRET: randomUUID(),
};

describe("env", () => {
  it("accepts a complete .env and strips the trailing slash from the URL", () => {
    const env = parseEnv(valid);
    assert.equal(env.CLICKHOUSE_URL, "http://clickhouse.interno:8123");
    assert.equal(env.CLICKHOUSE_USER, "usuario_leitura");
    assert.equal(env.ANTHROPIC_BASE_URL, undefined);
  });

  it("accepts the LiteLLM base URL without the trailing slash", () => {
    const env = parseEnv({
      ...valid,
      ANTHROPIC_BASE_URL: "https://litellm.interno/v1/",
    });
    assert.equal(env.ANTHROPIC_BASE_URL, "https://litellm.interno/v1");
  });

  it("lists every missing variable in a single error", () => {
    const rest = {
      CLICKHOUSE_URL: valid.CLICKHOUSE_URL,
      CLICKHOUSE_USER: valid.CLICKHOUSE_USER,
    };
    assert.throws(
      () => parseEnv(rest),
      (error: Error) => {
        for (const name of [
          "ANTHROPIC_API_KEY",
          "CLICKHOUSE_PASSWORD",
          "PSEUDONYM_SECRET",
        ]) {
          assert.match(error.message, new RegExp(name));
        }
        assert.doesNotMatch(error.message, /CLICKHOUSE_URL|CLICKHOUSE_USER/);
        return true;
      },
    );
  });

  it("rejects an invalid URL", () => {
    assert.throws(
      () => parseEnv({ ...valid, CLICKHOUSE_URL: "clickhouse.interno" }),
      /CLICKHOUSE_URL/,
    );
  });

  it("does not ask for admin credentials or a strong password", () => {
    const env = parseEnv({ ...valid, CLICKHOUSE_PASSWORD: "weak" });
    assert.equal(env.CLICKHOUSE_PASSWORD, "weak");
    assert.equal("CLICKHOUSE_ADMIN_USER" in env, false);
  });
});
