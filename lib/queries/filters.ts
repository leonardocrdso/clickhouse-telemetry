import { z } from "zod";
import { config } from "../../config.ts";
import { SEAT_TYPES } from "../seats.ts";
import { BRT_TODAY, seatSubquery } from "./catalog.ts";

export const filtersSchema = z
  .object({
    days: z
      .number()
      .int()
      .min(1)
      .max(config.usage.maxWindowDays)
      .optional()
      .describe(
        `Window in days ending today (default ${config.usage.defaultWindowDays})`,
      ),
    day: z.iso
      .date()
      .optional()
      .describe("A single day, YYYY-MM-DD (BRT); replaces the window"),
    source: z.string().optional().describe('"claude-code" or "lad-code"'),
    model: z.string().optional().describe("Exact model name"),
    user: z.string().optional().describe("Person alias"),
    seatType: z.enum(SEAT_TYPES).optional().describe("Seat type"),
  })
  .describe("Optional filters");

export type Filters = z.infer<typeof filtersSchema>;

export const windowDays = (filters: Filters = {}) =>
  filters.days ?? config.usage.defaultWindowDays;

const seatClause = (seatType: (typeof SEAT_TYPES)[number]) => {
  const seats = `SELECT user_email FROM (${seatSubquery()})`;
  return seatType === "unknown"
    ? `user_email NOT IN (${seats})`
    : `user_email IN (${seats} WHERE seat_type = {seatType:String})`;
};

export const buildWhere = (filters: Filters = {}) => {
  const clauses: string[] = [];
  const params: Record<string, unknown> = {};
  const add = (clause: string, key: string, value: unknown) => {
    clauses.push(clause);
    params[key] = value;
  };

  if (filters.day) add("day = {day:Date}", "day", filters.day);
  else add(`day >= ${BRT_TODAY} - {days:UInt16}`, "days", windowDays(filters));
  if (filters.source) add("source = {source:String}", "source", filters.source);
  if (filters.model) add("model = {model:String}", "model", filters.model);
  if (filters.user) add("user_email = {user:String}", "user", filters.user);
  if (filters.seatType) {
    clauses.push(seatClause(filters.seatType));
    if (filters.seatType !== "unknown") params.seatType = filters.seatType;
  }

  return { where: `WHERE ${clauses.join("\n  AND ")}`, params };
};
