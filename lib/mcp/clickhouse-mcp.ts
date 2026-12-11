import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import { StdioMCPTransport } from "@ai-sdk/mcp/mcp-stdio";
import { config } from "../../config.ts";
import { getEnv, type Env } from "../env.ts";

let clientPromise: Promise<MCPClient> | undefined;

const mcpEnv = (
  env: Pick<
    Env,
    "CLICKHOUSE_URL" | "CLICKHOUSE_USER" | "CLICKHOUSE_PASSWORD"
  > = getEnv(),
) => {
  const url = new URL(env.CLICKHOUSE_URL);
  return {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    CLICKHOUSE_HOST: url.hostname,
    CLICKHOUSE_PORT: url.port || "8123",
    CLICKHOUSE_SECURE: "false",
    CLICKHOUSE_USER: env.CLICKHOUSE_USER,
    CLICKHOUSE_PASSWORD: env.CLICKHOUSE_PASSWORD,
    CLICKHOUSE_DATABASE: config.clickhouse.database,
  };
};

const getClient = () => {
  clientPromise ??= createMCPClient({
    transport: new StdioMCPTransport({
      command: config.mcp.command,
      args: config.mcp.args,
      env: mcpEnv(),
    }),
    // classic handshake (initialize): on the first run uvx is still downloading the package
    // and the AI SDK protocol probe times out
    protocolVersionDiscovery: false,
  }).catch((error) => {
    clientPromise = undefined; // retry on the next message
    throw error;
  });
  return clientPromise;
};

export const getClickHouseMcpTools = async () => {
  const tools = await (await getClient()).tools();
  // we only use run_query from the MCP; the schema comes from our describe_schema (with JOIN keys)
  const { run_query } = tools;
  if (!run_query) {
    throw new Error(
      `The ClickHouse MCP server did not expose run_query (got: ${Object.keys(tools).join(", ")})`,
    );
  }
  return { runQuery: run_query };
};
