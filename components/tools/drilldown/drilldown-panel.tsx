"use client";

import { useAui } from "@assistant-ui/react";
import {
  ArrowLeftIcon,
  Loader2Icon,
  MessageSquareIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReveal } from "@/components/people/use-people";
import { useI18n } from "@/components/i18n/locale-provider";
import { SqlDetails } from "../sql-details";
import { StatsFooter } from "../stats-footer";
import { UserList } from "../users/user-list";
import { UserProfileView } from "../users/user-profile";
import type { Drilldown } from "./use-drilldown";
export const DrilldownPanel = ({ drilldown }: { drilldown: Drilldown }) => {
  const { state, open, cancel } = drilldown;
  const { t } = useI18n();
  const reveal = useReveal();
  const aui = useAui();
  if (state.status === "idle") return null;
  const askAgent = () => aui.thread().append(t.card.askPrompt(state.label));
  const askButton = (
    <Button variant="outline" size="sm" onClick={askAgent}>
      <MessageSquareIcon className="size-3.5" /> {t.card.askAgent}
    </Button>
  );

  return (
    <div className="mt-4 space-y-3 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{reveal(state.label)}</p>
        {state.status === "loading" ? (
          <Button variant="ghost" size="sm" onClick={cancel}>
            <Loader2Icon className="size-3.5 animate-spin" /> {t.card.cancel}{" "}
            <XIcon className="size-3.5" />
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={cancel}>
            <ArrowLeftIcon className="size-3.5" /> {t.card.back}
          </Button>
        )}
      </div>

      {state.status === "error" && (
        <p className="text-destructive text-sm">{state.message}</p>
      )}

      {state.status === "unavailable" && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground text-sm">{t.card.noAutoDetail}</p>
          {askButton}
        </div>
      )}

      {state.status === "done" && (
        <>
          {state.result.kind === "users" ? (
            <>
              <UserList
                users={state.result.rows}
                onSelect={(user) =>
                  open(user.userEmail, { kind: "user", user: user.userEmail })
                }
              />
              <StatsFooter stats={state.result.stats} />
              <SqlDetails sql={state.result.sql} params={state.result.params} />
            </>
          ) : (
            <>
              <UserProfileView profile={state.result} />
              <SqlDetails sql={state.result.sql} />
            </>
          )}
          <div className="flex justify-end">{askButton}</div>
        </>
      )}
    </div>
  );
};
