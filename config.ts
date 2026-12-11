export const config = {
  llm: {
    models: ["claude-haiku-5-5"],
    temperature: 0,
    maxSteps: 8,
    maxSqlFailures: 3,
  },

  clickhouse: {
    database: "telemetry",
    requestTimeoutMs: 60_000,
    maxExecutionTimeS: 30,
    timeZone: "America/Sao_Paulo",
  },

  usage: {
    defaultWindowDays: 30,
    maxWindowDays: 395,
    seatLookbackDays: 90,
    lowUsageHours: 5,
    premiumMinHours: 20,
    premiumMinCostUsd: 100,
  },

  seats: {
    premiumMonthlyUsd: null as number | null,
    standardMonthlyUsd: null as number | null,
  },

  privacy: {
    blockedKeys: ["workspace.host_paths", "error"],
  },

  queries: {
    maxRankItems: 25,
    maxPieSlices: 6,
    maxTrendSeries: 6,
    maxUsers: 200,
  },

  // official ClickHouse MCP over stdio
  // https://github.com/ClickHouse/mcp-clickhouse
  mcp: {
    command: "uvx",
    args: ["mcp-clickhouse"],
  },
};
