import { z } from "zod";
import { filtersSchema } from "../queries/filters.ts";

export const drilldownRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("users"), filters: filtersSchema.default({}) }),
  z.object({ kind: z.literal("user"), user: z.string().min(1) }),
]);

export type DrilldownRequest = z.infer<typeof drilldownRequest>;
