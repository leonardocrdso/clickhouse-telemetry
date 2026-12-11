import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { revealAliases } from "../lib/privacy/reveal.ts";

describe("revealAliases", () => {
  const people = { "u-1a2b3c4d": "maria.silva@example.com" };

  it("replaces known aliases and keeps unknown ones", () => {
    assert.equal(
      revealAliases("u-1a2b3c4d usou 3 h, u-ffffffff 1 h", people),
      "maria.silva@example.com usou 3 h, u-ffffffff 1 h",
    );
  });

  it("does not mutate its input", () => {
    const text = "u-1a2b3c4d";
    revealAliases(text, people);
    assert.equal(text, "u-1a2b3c4d");
  });
});
