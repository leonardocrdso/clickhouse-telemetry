"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { useI18n } from "@/components/i18n/locale-provider";
import { useReveal } from "@/components/people/use-people";
import { chartColor } from "../format";
import { Stat } from "../stat";
import { ToolCard } from "../tool-card";
import type { UserProfile, UserProfileOutput } from "../types";

const HOURS_CONFIG: ChartConfig = {
  hours: { label: "h", color: chartColor(0) },
};

const HoursByDay = ({ profile }: { profile: UserProfile }) => {
  const { t, fmt } = useI18n();
  if (!profile.hoursByDay.length) return null;
  return (
    <div>
      <p className="text-muted-foreground mb-1 text-xs">{t.user.hoursByDay}</p>
      <ChartContainer config={HOURS_CONFIG} className="aspect-auto h-40 w-full">
        <BarChart data={profile.hoursByDay}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={fmt.compact} width={32} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="hours" fill={chartColor(0)} radius={3} />
        </BarChart>
      </ChartContainer>
      <p className="text-muted-foreground mt-1 text-xs">{t.card.daysBrt}</p>
    </div>
  );
};

const CostByModel = ({ profile }: { profile: UserProfile }) => {
  const { t, fmt } = useI18n();
  if (!profile.costByModel.length) return null;
  return (
    <div>
      <p className="text-muted-foreground mb-1 text-xs">{t.user.costByModel}</p>
      <ul className="space-y-0.5 text-sm">
        {profile.costByModel.map((entry) => (
          <li key={entry.model} className="flex justify-between gap-4">
            <span>{entry.model}</span>
            <span className="tabular-nums">{fmt.usd(entry.costUsd)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const UserProfileView = ({ profile }: { profile: UserProfile }) => {
  const { t, fmt } = useI18n();
  const reveal = useReveal();
  const { summary } = profile;
  const never = t.user.never;

  return (
    <div className="space-y-4">
      <div>
        <p className="font-semibold">{reveal(profile.userEmail)}</p>
        <p className="text-muted-foreground text-xs">
          {t.seat.types[profile.seatType]} · {t.user.window(profile.days)} ·{" "}
          {t.user.firstSeen}: {profile.firstSeenAt ?? never} ·{" "}
          {t.user.lastActive}: {profile.lastActiveAt ?? never}
        </p>
      </div>
      {summary ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={t.user.hours} value={fmt.hours(summary.hours)} />
          <Stat label={t.user.cost} value={fmt.usd(summary.costUsd)} />
          <Stat label={t.user.tokens} value={fmt.compact(summary.tokens)} />
          <Stat label={t.user.sessions} value={fmt.number(summary.sessions)} />
          <Stat
            label={t.user.activeDays}
            value={fmt.number(summary.activeDays)}
          />
          <Stat
            label={t.user.linesOfCode}
            value={fmt.compact(summary.linesOfCode)}
          />
          <Stat label={t.user.commits} value={fmt.number(summary.commits)} />
          <Stat
            label={t.user.pullRequests}
            value={fmt.number(summary.pullRequests)}
          />
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t.user.noActivity}</p>
      )}
      <HoursByDay profile={profile} />
      <CostByModel profile={profile} />
      <p className="text-muted-foreground text-xs">{t.card.costEstimated}</p>
    </div>
  );
};

export const UserProfileCard = ({ output }: { output: UserProfileOutput }) => (
  <ToolCard title={output.title} badge="show_user" sql={output.sql}>
    <UserProfileView profile={output} />
  </ToolCard>
);
