/**
 * OpenAI (GPT) Handler
 *
 * Reference: Roo-Code-main/src/api/providers/openai.ts
 *
 * This handler:
 * 1. Converts messages from Anthropic format to OpenAI format (convertToOpenAiMessages)
 * 2. Converts tool schemas for OpenAI strict mode
 * 3. Calls the OpenAI SDK
 * 4. Converts stream events to unified ApiStreamChunk
 */

import { Anthropic } from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { ApiStream, ApiHandlerMetadata, ModelInfo } from "../types.js";
import { BaseProvider } from "./base-provider.js";
import { convertToOpenAiMessages } from "../transform/openai-format.js";

interface OpenAiHandlerOptions {
  apiKey: string;
  baseUrl?: string;
  modelId?: string;
}

export class OpenAiHandler extends BaseProvider {
  private client: OpenAI;
  private modelId: string;

  constructor(options: OpenAiHandlerOptions) {
    super();
    this.modelId = options.modelId ?? "gpt-4o";
    this.client = new OpenAI({
      apiKey: options.apiKey,
      baseURL: options.baseUrl || "https://api.openai.com/v1",
    });
  }

  async *createMessage(
    systemPrompt: string,
    messages: Anthropic.Messages.MessageParam[],
    metadata?: ApiHandlerMetadata,
  ): ApiStream {
    // Step 1: Convert messages from Anthropic format to OpenAI format
    // This is the CORE transformation — Roo-Code's convertToOpenAiMessages (509 lines)
    const systemMessage: OpenAI.Chat.ChatCompletionSystemMessageParam = {
      role: "system",
      content: systemPrompt,
    };
    const convertedMessages = [systemMessage, ...convertToOpenAiMessages(messages)];

    // Step 2: Convert tools for OpenAI strict mode
    const tools = this.convertToolsForOpenAI(metadata?.tools);

    // Step 3: Call OpenAI SDK
    // Reference: Roo-Code-main/src/api/providers/openai.ts:155-175
    const requestParams: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
      model: this.modelId,
      temperature: 0,
      messages: convertedMessages,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (tools && tools.length > 0) {
      requestParams.tools = tools;
      if (metadata?.tool_choice) {
        requestParams.tool_choice = metadata.tool_choice;
      }
    }
    const stream = await this.client.chat.completions.create(requestParams);

    // Step 4: Convert stream events to unified ApiStreamChunk
    // Reference: Roo-Code-main/src/api/providers/openai.ts:192-218
    const activeToolCallIds = new Set<string>();
    let lastUsage: { prompt_tokens?: number; completion_tokens?: number } | null = null;

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta;
      const finishReason = chunk.choices?.[0]?.finish_reason;

      if (delta) {
        // Text content
        if (delta.content) {
          yield { type: "text", text: delta.content };
        }

        // Reasoning content (for models that support it)
        if ("reasoning_content" in delta && (delta as any).reasoning_content) {
          yield {
            type: "reasoning",
            text: ((delta as any).reasoning_content as string) || "",
          };
        }

        // Tool calls
        if (delta.tool_calls) {
          for (const toolCall of delta.tool_calls) {
            if (toolCall.id) {
              activeToolCallIds.add(toolCall.id);
            }
            yield {
              type: "tool_call_partial",
              index: toolCall.index,
              id: toolCall.id,
              name: toolCall.function?.name,
              arguments: toolCall.function?.arguments,
            };
          }
        }
      }

      // Tool call end signal
      if (finishReason === "tool_calls" && activeToolCallIds.size > 0) {
        for (const id of activeToolCallIds) {
          yield { type: "tool_call_end", id };
        }
        activeToolCallIds.clear();
      }

      // Track usage (some providers send it on every chunk; we only emit the final one)
      if (chunk.usage) {
        lastUsage = chunk.usage;
      }
    }

    // Emit usage once at the end of the stream
    if (lastUsage) {
      yield {
        type: "usage",
        inputTokens: lastUsage.prompt_tokens ?? 0,
        outputTokens: lastUsage.completion_tokens ?? 0,
      };
    }
  }

  getModel() {
    return {
      id: this.modelId,
      info: {
        maxTokens: 16384,
        contextWindow: 128000,
        supportsTools: true,
        supportsStreaming: true,
      } satisfies ModelInfo,
    };
  }
}
