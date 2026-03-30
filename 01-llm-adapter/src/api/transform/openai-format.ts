/**
 * Convert Anthropic messages to OpenAI messages.
 *
 * Reference: Roo-Code-main/src/api/transform/openai-format.ts:276-509
 *
 * This is the CORE transformation. Key differences handled:
 * 1. tool_result blocks in user messages → independent role:"tool" messages
 * 2. tool_use blocks in assistant messages → tool_calls field
 * 3. tool_use.input (object) → function.arguments (JSON string)
 * 4. Image source format conversion
 */

import { Anthropic } from "@anthropic-ai/sdk";
import OpenAI from "openai";

export function convertToOpenAiMessages(
  anthropicMessages: Anthropic.Messages.MessageParam[],
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const openAiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [];

  for (const msg of anthropicMessages) {
    // Handle string content (simplified messages)
    if (typeof msg.content === "string") {
      openAiMessages.push({ role: msg.role, content: msg.content });
      continue;
    }

    if (msg.role === "user") {
      // Split user message content into tool results and non-tool content
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      const nonToolContent: (Anthropic.TextBlockParam | Anthropic.ImageBlockParam)[] = [];

      for (const block of msg.content) {
        if (block.type === "tool_result") {
          toolResults.push(block);
        } else if (block.type === "text" || block.type === "image") {
          nonToolContent.push(block);
        }
      }

      // Emit tool result messages FIRST (must follow assistant tool_calls)
      // Reference: Roo-Code openai-format.ts:348-374
      for (const toolResult of toolResults) {
        let content: string;
        if (typeof toolResult.content === "string") {
          content = toolResult.content;
        } else {
          content =
            toolResult.content
              ?.map((part) => (part.type === "text" ? part.text : ""))
              .join("\n") ?? "";
        }
        openAiMessages.push({
          role: "tool",
          tool_call_id: toolResult.tool_use_id,
          content: content || "(empty)",
        });
      }

      // Emit remaining non-tool content as user message
      const filteredContent = nonToolContent.filter(
        (part) => part.type === "image" || (part.type === "text" && part.text),
      );

      if (filteredContent.length > 0) {
        openAiMessages.push({
          role: "user",
          content: filteredContent.map((part) => {
            if (part.type === "image") {
              if (part.source.type === "base64") {
                return {
                  type: "image_url" as const,
                  image_url: {
                    url: `data:${part.source.media_type};base64,${part.source.data}`,
                  },
                };
              }
              return {
                type: "image_url" as const,
                image_url: { url: part.source.url },
              };
            }
            return { type: "text" as const, text: part.text };
          }),
        });
      }
    } else if (msg.role === "assistant") {
      // Split assistant content into text and tool_use blocks
      const textParts: string[] = [];
      const toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = [];

      for (const block of msg.content) {
        if (block.type === "text") {
          textParts.push(block.text);
        } else if (block.type === "tool_use") {
          // Key difference: input (object) → arguments (JSON string)
          toolCalls.push({
            id: block.id,
            type: "function",
            function: {
              name: block.name,
              arguments: JSON.stringify(block.input),
            },
          });
        }
      }

      const assistantMsg: OpenAI.Chat.ChatCompletionAssistantMessageParam = {
        role: "assistant",
        content: textParts.join("\n") || "",
      };

      if (toolCalls.length > 0) {
        assistantMsg.tool_calls = toolCalls;
      }

      openAiMessages.push(assistantMsg);
    }
  }

  return openAiMessages;
}
