"use client";
import type { ToolCallMessagePartProps, Toolkit } from "@assistant-ui/react";
import type { ComponentType } from "react";
import { RankChart } from "./charts/rank-chart";
import { ScatterChart } from "./charts/scatter-chart";
import { TrendChart } from "./charts/trend-chart";
import { SeatReview } from "./seats/seat-review";
import { NextSteps } from "./next-steps";
import type { SuggestNextStepsInput } from "../../lib/tools/suggest-next-steps.ts";
import { SqlResult } from "./sql/sql-result";
import { UserProfileCard } from "./users/user-profile";
import { ToolError, ToolLoading } from "./tool-card";
import { ToolFallback } from "@/components/assistant-ui/elements/tool-fallback.aui";
import { useI18n } from "@/components/i18n/locale-provider";
import type { Messages } from "@/lib/i18n/index.ts";
const errorMessage = (error: unknown, fallback: string): string => {
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const {
      message,
      errorText,
      error: inner,
    } = error as Record<string, unknown>;
    if (typeof errorText === "string") return errorText;
    if (typeof message === "string") return message;
    if (inner) return errorMessage(inner, fallback);
    return JSON.stringify(error);
  }
  return fallback;
};
type ToolKey = keyof Messages["tool"]["loading"];

const render = <T,>(Component: ComponentType<{ output: T }>, key: ToolKey) =>
  function ToolRender({
    toolName,
    args,
    result,
    status,
    isError,
  }: ToolCallMessagePartProps<Record<string, unknown>, T>) {
    const { t } = useI18n();
    const friendly = (message: string) =>
      message.startsWith("Invalid input for tool")
        ? t.tool.invalidInput
        : message;
    const body = (() => {
      if (status.type === "running")
        return <ToolLoading label={t.tool.loading[key]} />;
      if (status.type === "incomplete") {
        return (
          <ToolError
            message={
              status.reason === "cancelled"
                ? t.tool.cancelledShort
                : friendly(
                    errorMessage(
                      status.error ?? t.tool.unfinished,
                      t.tool.failed,
                    ),
                  )
            }
          />
        );
      }
      if (isError || result === undefined)
        return (
          <ToolError message={friendly(errorMessage(result, t.tool.failed))} />
        );
      return <Component output={result} />;
    })();

    return (
      <div className="mt-2">
        <ToolFallback.Root>
          <ToolFallback.Trigger
            toolName={toolName}
            status={status}
            isError={isError}
          />
          <ToolFallback.Content>
            <ToolFallback.Args argsText={JSON.stringify(args, null, 2)} />
          </ToolFallback.Content>
        </ToolFallback.Root>
        {body}
      </div>
    );
  };
const NextStepsRender = ({
  result,
  status,
}: ToolCallMessagePartProps<SuggestNextStepsInput, SuggestNextStepsInput>) =>
  status.type === "complete" && result ? <NextSteps input={result} /> : null;

export const toolkit: Toolkit = {
  rank_by: {
    type: "backend",
    display: "standalone",
    render: render(RankChart, "rank_by"),
  },
  trend_over_time: {
    type: "backend",
    display: "standalone",
    render: render(TrendChart, "trend_over_time"),
  },
  compare_scatter: {
    type: "backend",
    display: "standalone",
    render: render(ScatterChart, "compare_scatter"),
  },
  show_user: {
    type: "backend",
    display: "standalone",
    render: render(UserProfileCard, "show_user"),
  },
  seat_review: {
    type: "backend",
    display: "standalone",
    render: render(SeatReview, "seat_review"),
  },
  run_query: {
    type: "backend",
    display: "standalone",
    render: render(SqlResult, "run_query"),
  },
  suggest_next_steps: {
    type: "backend",
    display: "standalone",
    render: NextStepsRender,
  },
};
