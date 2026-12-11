import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage } from "ai";

Object.assign(process.env, {
  ANTHROPIC_API_KEY: "test-key",
  CLICKHOUSE_URL: "http://localhost:8123",
  CLICKHOUSE_USER: "test",
  CLICKHOUSE_PASSWORD: "test",
  PSEUDONYM_SECRET: "fixed-test-secret",
});

const { aliasFor } = await import("../lib/privacy/aliases.ts");
const { toModelMessages } = await import("../lib/agent/model-messages.ts");
const { recentClicks } = await import("../lib/agent/ui-context.ts");
const { rankByTool } = await import("../lib/tools/rank-by.ts");
const { getSystemPrompt } = await import("../prompts/v1/system.ts");

const MARIA = "maria.silva@example.com";
const JOAO = "joao.souza@example.com";
const alias = aliasFor(MARIA);

const thread: UIMessage[] = [
  {
    id: "u1",
    role: "user",
    parts: [{ type: "text", text: `Quanto ${MARIA} gastou?` }],
  },
  {
    id: "a1",
    role: "assistant",
    parts: [
      {
        type: "tool-rank_by",
        toolCallId: "call-1",
        state: "output-available",
        input: {
          title: "Top",
          dimension: "user",
          metric: "cost_usd",
          order: "desc",
          limit: 10,
          variant: "bar",
        },
        output: {
          title: `Top ${MARIA}`,
          rows: [
            { label: MARIA, value: 10 },
            { label: JOAO, value: 5 },
          ],
          sql: "",
          params: {},
          stats: { elapsedMs: 1, readRows: 2, readBytes: 3 },
          variant: "bar",
          dimension: "user",
          metric: "cost_usd",
          order: "desc",
          dimensionLabel: "Person",
          metricLabel: "Estimated cost (US$)",
          filters: {},
        },
      },
    ],
  },
  {
    id: "u2",
    role: "user",
    parts: [{ type: "text", text: "E o João?" }],
  },
] as UIMessage[];

describe("what the model receives from /api/chat (AC-006)", () => {
  it("user text, history tool results and the system prompt carry aliases, never e-mails", async () => {
    const clicks = recentClicks(
      [
        {
          messageId: "a1",
          label: `Perfil de ${MARIA}`,
          people: [MARIA],
          filters: { user: MARIA },
        },
      ],
      new Set(["u1", "a1", "u2"]),
    );
    const modelMessages = await toModelMessages(thread, {
      rank_by: rankByTool,
    });
    const payload = JSON.stringify({
      messages: modelMessages,
      system: getSystemPrompt("pt-BR", clicks),
    });

    assert.doesNotMatch(payload, /@/);
    assert.ok(payload.includes(alias), "Maria's alias is present");
    assert.ok(
      payload.includes(aliasFor(JOAO)),
      "history result is sanitized, not dropped",
    );
    assert.match(payload, /"totalRows":2/);
    assert.doesNotMatch(payload, /readBytes/);
  });

  it("an e-mail cut by the label limit does not leak half of it", () => {
    const [click] = recentClicks(
      [{ messageId: "a", label: `${"x".repeat(185)} ${MARIA}` }],
      new Set(["a"]),
    );
    assert.doesNotMatch(click!.label, /@/);
  });
});
