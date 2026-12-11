"use client";

import { TriangleAlertIcon } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-provider";
import { useReveal } from "@/components/people/use-people";
import { seatSavings } from "../../../lib/seats.ts";
import { DrilldownPanel } from "../drilldown/drilldown-panel";
import { useDrilldown } from "../drilldown/use-drilldown";
import { Stat } from "../stat";
import { ToolCard } from "../tool-card";
import type { SeatReviewOutput, SeatReviewRow } from "../types";
import { SeatClassBadge } from "./seat-class-badge";

const PriceWarning = ({ message }: { message: string }) => (
  <p className="flex items-center gap-1.5 rounded-md bg-amber-500/10 p-2 text-xs text-amber-600 dark:text-amber-400">
    <TriangleAlertIcon className="size-3.5 shrink-0" />
    {message}
  </p>
);

const Summary = ({ output }: { output: SeatReviewOutput }) => {
  const { t, fmt } = useI18n();
  const { savings } = output;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Stat label={t.seat.cut} value={fmt.number(savings.cut)} />
      <Stat label={t.seat.downgrade} value={fmt.number(savings.downgrade)} />
      <Stat
        label={t.seat.unknownSeats}
        value={fmt.number(savings.unknownSeats)}
      />
      {savings.monthlyUsd === null ? (
        <PriceWarning message={t.seat.priceMissing} />
      ) : (
        <Stat
          label={t.seat.monthlySavings}
          value={fmt.usd(savings.monthlyUsd)}
        />
      )}
    </div>
  );
};

type ReviewTableProps = {
  output: SeatReviewOutput;
  onSelect: (row: SeatReviewRow) => void;
};

const ReviewTable = ({ output, onSelect }: ReviewTableProps) => {
  const { t, fmt } = useI18n();
  const reveal = useReveal();
  const showSavings = output.savings.monthlyUsd !== null;
  const rowSavings = (row: SeatReviewRow) => seatSavings([row]).monthlyUsd ?? 0;

  return (
    <div className="max-h-96 overflow-auto rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted sticky top-0">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">
              {t.user.person}
            </th>
            <th className="px-2 py-1.5 text-left font-medium">{t.user.seat}</th>
            <th className="px-2 py-1.5 text-left font-medium">
              {t.seat.status}
            </th>
            <th className="px-2 py-1.5 text-right font-medium">
              {t.user.hours}
            </th>
            <th className="px-2 py-1.5 text-right font-medium">
              {t.user.cost}
            </th>
            <th className="px-2 py-1.5 text-left font-medium">
              {t.user.lastDay}
            </th>
            {showSavings && (
              <th className="px-2 py-1.5 text-right font-medium">
                {t.seat.savings}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {output.rows.map((row) => (
            <tr key={row.userEmail} className="border-t">
              <td className="px-2 py-1">
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() => onSelect(row)}
                >
                  {reveal(row.userEmail)}
                </button>
              </td>
              <td className="px-2 py-1">{t.seat.types[row.seatType]}</td>
              <td className="px-2 py-1">
                <SeatClassBadge seatClass={row.class} />
              </td>
              <td className="px-2 py-1 text-right tabular-nums">
                {fmt.hours(row.hours)}
              </td>
              <td className="px-2 py-1 text-right tabular-nums">
                {fmt.usd(row.costUsd)}
              </td>
              <td className="px-2 py-1">{row.lastActiveDay ?? "—"}</td>
              {showSavings && (
                <td className="px-2 py-1 text-right tabular-nums">
                  {fmt.usd(rowSavings(row))}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const SeatReview = ({ output }: { output: SeatReviewOutput }) => {
  const { t } = useI18n();
  const drilldown = useDrilldown();
  const open = (row: SeatReviewRow) =>
    drilldown.open(row.userEmail, { kind: "user", user: row.userEmail });

  return (
    <ToolCard
      title={output.title}
      badge={t.user.window(output.days)}
      stats={output.stats}
      sql={output.sql}
    >
      <div className="space-y-3">
        <Summary output={output} />
        <ReviewTable output={output} onSelect={open} />
        <p className="text-muted-foreground text-xs">{t.card.costEstimated}</p>
      </div>
      <DrilldownPanel drilldown={drilldown} />
    </ToolCard>
  );
};
