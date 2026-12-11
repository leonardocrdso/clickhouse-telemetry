"use client";

import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/components/i18n/locale-provider";
import type { SeatClass } from "../../../lib/seats.ts";

const CLASS_VARIANT = {
  inactive: "destructive",
  low: "secondary",
  downgrade: "outline",
  ok: "ghost",
} as const;

export const SeatClassBadge = ({ seatClass }: { seatClass: SeatClass }) => {
  const { t } = useI18n();
  return (
    <Badge variant={CLASS_VARIANT[seatClass]}>
      {t.seat.classes[seatClass]}
    </Badge>
  );
};
