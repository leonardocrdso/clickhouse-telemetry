import { getClickHouseMcpTools } from "../mcp/clickhouse-mcp.ts";
import { compareScatterTool } from "./compare-scatter.ts";
import { describeSchemaTool } from "./describe-schema.ts";
import { rankByTool } from "./rank-by.ts";
import { createRunQueryTool } from "./run-query.ts";
import { seatReviewTool } from "./seat-review.ts";
import { showUserTool } from "./show-user.ts";
import { suggestNextStepsTool } from "./suggest-next-steps.ts";
import { trendOverTimeTool } from "./trend-over-time.ts";

export const createTools = async () => {
  const mcp = await getClickHouseMcpTools();
  return {
    rank_by: rankByTool,
    trend_over_time: trendOverTimeTool,
    compare_scatter: compareScatterTool,
    show_user: showUserTool,
    seat_review: seatReviewTool,
    describe_schema: describeSchemaTool,
    run_query: createRunQueryTool(mcp.runQuery, { failures: 0 }),
    suggest_next_steps: suggestNextStepsTool,
  };
};
