import { createClient, type ClickHouseClient } from "@clickhouse/client";
import { config } from "../../config.ts";
import { getEnv } from "../env.ts";

let client: ClickHouseClient | undefined;

export const getClient = () => {
  const env = getEnv();
  client ??= createClient({
    url: env.CLICKHOUSE_URL,
    username: env.CLICKHOUSE_USER,
    password: env.CLICKHOUSE_PASSWORD,
    database: config.clickhouse.database,
    request_timeout: config.clickhouse.requestTimeoutMs,
    application: "telemetry-seat-analyst",
    clickhouse_settings: {
      max_execution_time: config.clickhouse.maxExecutionTimeS,
    },
  });
  return client;
};
