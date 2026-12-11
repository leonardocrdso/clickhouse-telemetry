import { tool } from "ai";
import { z } from "zod";
import { config } from "../../config.ts";
import { userProfile } from "../queries/users.ts";
import { COST_NOTE, modelJson } from "./model-output.ts";
import type { UserProfileOutput } from "./outputs.ts";
import {
  defaultPeopleLoader,
  emailOfAlias,
  type PeopleLoader,
} from "./people.ts";

export const showUserInput = z.object({
  title: z.string().describe("Short card title, in the response language"),
  user: z
    .string()
    .describe("Person alias (u-xxxxxxxx) as seen in tool results"),
  days: z
    .number()
    .int()
    .min(1)
    .max(config.usage.maxWindowDays)
    .optional()
    .describe(`Window in days (default ${config.usage.defaultWindowDays})`),
});

export type ShowUserInput = z.infer<typeof showUserInput>;

export const createShowUserTool = (
  loadPeopleFn: PeopleLoader = defaultPeopleLoader,
) =>
  tool({
    description:
      "Profile of ONE person (by alias): window KPIs, seat type, first seen, last activity (BRT), hours per day and cost per model. Use it for questions about a single person.",
    inputSchema: showUserInput,
    execute: async (
      { title, user, days },
      { abortSignal },
    ): Promise<UserProfileOutput> => {
      const people = await loadPeopleFn(abortSignal);
      const profile = await userProfile(
        emailOfAlias(user, people),
        days,
        abortSignal,
      );
      return { ...profile, title };
    },
    toModelOutput: ({ output }) =>
      modelJson({
        title: output.title,
        user: output.userEmail,
        days: output.days,
        seatType: output.seatType,
        firstSeenAt: output.firstSeenAt,
        lastActiveAt: output.lastActiveAt,
        summary: output.summary,
        hoursByDay: output.hoursByDay,
        costByModel: output.costByModel,
        note: `The user is already seeing the profile card. Comment on the highlights in 1-3 sentences. ${COST_NOTE}`,
      }),
  });

export const showUserTool = createShowUserTool();
