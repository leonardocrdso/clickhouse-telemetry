"use client";

import { useAui } from "@assistant-ui/react";
import { SparklesIcon } from "lucide-react";
import { useState } from "react";
import { useReveal } from "@/components/people/use-people";
import { useI18n } from "@/components/i18n/locale-provider";
import type { SuggestNextStepsInput } from "../../lib/tools/suggest-next-steps.ts";

const chip =
  "border-foreground/15 hover:bg-foreground/[0.04] hover:border-foreground/30 rounded-full border px-3 py-1 text-sm transition-colors";

export const NextSteps = ({ input }: { input: SuggestNextStepsInput }) => {
  const { t } = useI18n();
  const reveal = useReveal();
  const aui = useAui();
  const [answered, setAnswered] = useState(false);

  const send = (prompt: string) => aui.thread().append(prompt);

  return (
    <div className="my-3 space-y-3">
      {input.question && !answered && (
        <div className="bg-muted/40 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
          <p className="mr-auto text-sm">{reveal(input.question.text)}</p>
          <button
            type="button"
            className={`${chip} bg-primary text-primary-foreground hover:bg-primary/90 border-transparent`}
            onClick={() => {
              setAnswered(true);
              send(input.question!.yesPrompt);
            }}
          >
            {t.nextSteps.yes}
          </button>
          <button
            type="button"
            className={chip}
            onClick={() => setAnswered(true)}
          >
            {t.nextSteps.no}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground flex items-center gap-1 text-xs">
          <SparklesIcon className="size-3.5" /> {t.nextSteps.title}
        </span>
        {input.followUps.map((followUp) => (
          <button
            key={followUp.prompt}
            type="button"
            className={chip}
            onClick={() => send(followUp.prompt)}
          >
            {reveal(followUp.label)}
          </button>
        ))}
      </div>
    </div>
  );
};
