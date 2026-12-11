import { config } from "../config.ts";
import { getClient } from "../lib/clickhouse/client.ts";

const REQUIRED = [
  "events",
  "metrics",
  "metrics_daily",
  "spans",
  "user_first_seen",
];

const fail = (message: string): never => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

const client = getClient();
try {
  const found = await client
    .query({
      query: "SELECT name FROM system.tables WHERE database = {db:String}",
      query_params: { db: config.clickhouse.database },
      format: "JSONEachRow",
    })
    .then((result) => result.json<{ name: string }>());
  const names = new Set(found.map((row) => row.name));
  const missing = REQUIRED.filter((table) => !names.has(table));

  if (missing.length) {
    fail(
      `Missing in "${config.clickhouse.database}": ${missing.join(", ")}. Check that CLICKHOUSE_USER can read the telemetry database.`,
    );
  }

  console.log(`database ready: ${REQUIRED.join(", ")}`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /Authentication failed|password is incorrect|AUTHENTICATION_FAILED/i.test(
      message,
    )
  )
    fail("CLICKHOUSE_USER or CLICKHOUSE_PASSWORD was rejected. Check .env.");
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|Timeout/i.test(message))
    fail(
      `Could not reach ClickHouse at CLICKHOUSE_URL (${message.slice(0, 120)}). The database is only reachable from the internal network.`,
    );
  if (/UNKNOWN_DATABASE|Database .* does not exist/i.test(message))
    fail(`The "${config.clickhouse.database}" database does not exist.`);
  fail(message.slice(0, 300));
} finally {
  await client.close();
}
