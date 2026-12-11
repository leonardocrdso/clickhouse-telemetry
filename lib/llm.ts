import { createAnthropic } from "@ai-sdk/anthropic";
import { config } from "../config.ts";
import { getEnv } from "./env.ts";

let anthropic: ReturnType<typeof createAnthropic> | undefined;

const getAnthropic = () =>
  (anthropic ??= createAnthropic({
    apiKey: getEnv().ANTHROPIC_API_KEY,
    baseURL: getEnv().ANTHROPIC_BASE_URL,
  }));

export const getModel = (models: string[] = config.llm.models) => ({
  model: getAnthropic()(models[0] ?? config.llm.models[0]),
});
