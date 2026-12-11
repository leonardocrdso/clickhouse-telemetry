import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { config } from "../config.ts";
import { modelLabel, withPreferred } from "../lib/model-label.ts";

describe("model chip in the header", () => {
  it("turns Anthropic ids into readable names", () => {
    assert.deepEqual(modelLabel("claude-haiku-5-5"), {
      id: "claude-haiku-5-5",
      provider: "",
      name: "Claude Haiku 5.5",
      free: false,
    });
    assert.equal(modelLabel("claude-sonnet-5-5").name, "Claude Sonnet 5.5");
  });

  it("labels every model in config.ts", () => {
    for (const id of config.llm.models) {
      assert.ok(modelLabel(id).name.length > 0, id);
    }
  });

  it("puts the picked model first and ignores models not in config.ts", () => {
    const models = ["a", "b", "c"];
    assert.deepEqual(withPreferred(models, "c"), ["c", "a", "b"]);
    assert.deepEqual(withPreferred(models, "evil/model"), ["a", "b", "c"]);
    assert.deepEqual(withPreferred(models, undefined), ["a", "b", "c"]);
  });
});
