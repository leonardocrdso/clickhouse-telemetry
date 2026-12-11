import { config } from "../config.ts";

export const SEAT_TYPES = ["premium", "standard", "unknown"] as const;
export type SeatType = (typeof SEAT_TYPES)[number];
export type SeatClass = "inactive" | "low" | "downgrade" | "ok";

type ClassifyInput = {
  hours: number;
  costUsd: number;
  seatType: SeatType;
  days: number;
  usedAi?: boolean;
};

const BASE_WINDOW_DAYS = 30;

export const classifySeat = ({
  hours,
  costUsd,
  seatType,
  days,
  usedAi = hours > 0,
}: ClassifyInput): SeatClass => {
  const scale = days / BASE_WINDOW_DAYS;
  const { lowUsageHours, premiumMinHours, premiumMinCostUsd } = config.usage;
  if (!usedAi) return "inactive";
  if (hours < lowUsageHours * scale) return "low";
  const lowPremiumUsage =
    hours < premiumMinHours * scale && costUsd < premiumMinCostUsd * scale;
  return seatType === "premium" && lowPremiumUsage ? "downgrade" : "ok";
};

type SeatPrices = {
  premiumMonthlyUsd: number | null;
  standardMonthlyUsd: number | null;
};

type ClassifiedSeat = { class: SeatClass; seatType: SeatType };

export type SeatSavings = {
  cut: number;
  downgrade: number;
  unknownSeats: number;
  monthlyUsd: number | null;
};

const isCut = (seat: ClassifiedSeat) =>
  seat.class === "inactive" || seat.class === "low";

const monthlyUsd = (seats: ClassifiedSeat[], prices: SeatPrices) => {
  const { premiumMonthlyUsd: premium, standardMonthlyUsd: standard } = prices;
  if (premium === null || standard === null) return null;
  const seatPrice = { premium, standard, unknown: 0 };
  return seats.reduce((total, seat) => {
    if (isCut(seat)) return total + seatPrice[seat.seatType];
    if (seat.class === "downgrade") return total + premium - standard;
    return total;
  }, 0);
};

export const seatSavings = (
  seats: ClassifiedSeat[],
  prices: SeatPrices = config.seats,
): SeatSavings => ({
  cut: seats.filter(isCut).length,
  downgrade: seats.filter((seat) => seat.class === "downgrade").length,
  unknownSeats: seats.filter(
    (seat) => seat.seatType === "unknown" && seat.class !== "ok",
  ).length,
  monthlyUsd: monthlyUsd(seats, prices),
});
