import {
  convertToModelMessages,
  type ModelMessage,
  type ToolSet,
  type UIMessage,
} from "ai";
import { forModel } from "../privacy/for-model.ts";

const sanitizeMessage = (message: UIMessage): UIMessage => ({
  ...message,
  parts: message.parts.map((part) =>
    part.type === "text" ? { ...part, text: forModel(part.text) } : part,
  ),
});

export const toModelMessages = (
  messages: UIMessage[],
  tools: ToolSet,
): Promise<ModelMessage[]> =>
  convertToModelMessages(messages.map(sanitizeMessage), { tools });
