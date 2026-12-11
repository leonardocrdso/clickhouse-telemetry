"use client";

import { useAuiState } from "@assistant-ui/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DrilldownRequest } from "../../../lib/drilldown/schema.ts";
import type { QueryStats, UserProfile, UserSummary } from "../types";
import { useUiContext } from "./ui-context";

export type DrilldownResult =
  | {
      kind: "users";
      rows: UserSummary[];
      sql: string;
      params: Record<string, unknown>;
      stats: QueryStats;
    }
  | ({ kind: "user" } & UserProfile);

const MAX_CONTEXT_PEOPLE = 5;

const peopleOf = (result: DrilldownResult): string[] =>
  result.kind === "users"
    ? result.rows.slice(0, MAX_CONTEXT_PEOPLE).map((user) => user.userEmail)
    : [result.userEmail];

type DrilldownState =
  | { status: "idle" }
  | { status: "loading"; label: string }
  | { status: "done"; label: string; result: DrilldownResult }
  | { status: "error"; label: string; message: string }
  | { status: "unavailable"; label: string };

export const useDrilldown = () => {
  const [state, setState] = useState<DrilldownState>({ status: "idle" });
  const controllerRef = useRef<AbortController | null>(null);
  const messageId = useAuiState((s) => s.message.id);
  const pushContext = useUiContext((s) => s.push);

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState({ status: "idle" });
  }, []);

  const open = useCallback(
    async (label: string, request: DrilldownRequest) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setState({ status: "loading", label });

      try {
        const response = await fetch("/api/drilldown", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(request),
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? response.statusText);
        setState({ status: "done", label, result: body });
        pushContext({
          messageId,
          label,
          filters: request.kind === "users" ? request.filters : undefined,
          people: peopleOf(body as DrilldownResult),
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          label,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
    [messageId, pushContext],
  );

  const unavailable = useCallback((label: string) => {
    controllerRef.current?.abort();
    setState({ status: "unavailable", label });
  }, []);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { state, open, cancel, unavailable };
};

export type Drilldown = ReturnType<typeof useDrilldown>;
