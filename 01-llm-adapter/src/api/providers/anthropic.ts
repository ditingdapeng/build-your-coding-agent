/**
 * Anthropic (Claude) Handler
 *
 * Reference: Roo-Code-main/src/api/providers/anthropic.ts
 *
 * This handler:
 * 1. Takes messages in Anthropic format (no conversion needed — it IS the internal standard)
 * 2. Converts tool definitions from OpenAI format to Anthropic format
 * 3. Calls the Anthropic SDK
 * 4. Converts stream events to unified ApiStreamChunk
 */

import { Anthropic } from "@anthropic-ai/sdk";
import type { ApiStream, ApiHandlerMetadata, ModelInfo } from "../types.js";
import { BaseProvider } from "./base-provider.js";

interface AnthropicHandlerOptions {
  apiKey: string;
  baseUrl?: string;
  modelId?: string;
}

/**
 * Convert OpenAI tool format to Anthropic tool format.
 * Reference: Roo-Code uses convertOpenAIToolsToAnthropic from converters.ts
 *
 * OpenAI:     { type: "function", function: { name, description, parameters } }
 * Anthropic:  { name, description, input_schema }
 */
function convertOpenAIToolsToAnthropic(
  tools: ApiHandlerMetadata["tools"],
): Anthropic.Tool[] {
  if (!tools) return [];
  return tools
    .filter((t) => t.type === "function")
    .map((t) => ({
      name: t.function.name,
      description: t.function.description ?? "",
      input_schema: t.function.parameters as Anthropic.Tool.InputSchema,
    }));
}

export class AnthropicHandler extends BaseProvider {
  private client: Anthropic;
  private modelId: string;

  constructor(options: AnthropicHandlerOptions) {
    super();
    this.modelId = options.modelId ?? "claude-sonnet-4-20250514";
    this.client = new Anthropic({
      apiKey: options.apiKey,
      baseURL: options.baseUrl || undefined,
    });
  }

  async *createMessage(
    systemPrompt: string,
    messages: Anthropic.Messages.MessageParam[],
    metadata?: ApiHandlerMetadata,
  ): ApiStream {
    // Step 1: No message conversion needed — internal standard IS Anthropic
    // (In Roo-Code, filterNonAnthropicBlocks is called here to clean up blocks
    //  from other providers left in conversation history after provider switching)

    // Step 2: Convert tools from OpenAI format to Anthropic format
    const tools = convertOpenAIToolsToAnthropic(metadata?.tools);

    // Step 3: Call Anthropic SDK
    const stream = await this.client.messages.create({
      model: this.modelId,
      max_tokens: 8192,
      temperature: 0,
      system: [{ type: "text", text: systemPrompt }],
      messages,
      tools: tools.length > 0 ? tools : undefined,
      stream: true,
    });

    // Step 4: Convert stream events to unified ApiStreamChunk
    // Reference: Roo-Code-main/src/api/providers/anthropic.ts:214-314
    let inputTokens = 0;
    let outputTokens = 0;

    for await (const chunk of stream) {
      switch (chunk.type) {
        case "message_start": {
          const usage = chunk.message.usage;
          inputTokens += usage.input_tokens ?? 0;
          outputTokens += usage.output_tokens ?? 0;
          yield {
            type: "usage",
            inputTokens: usage.input_tokens ?? 0,
            outputTokens: usage.output_tokens ?? 0,
          };
          break;
        }

        case "content_block_start":
          if (chunk.content_block.type === "text") {
            yield { type: "text", text: chunk.content_block.text };
          } else if (chunk.content_block.type === "thinking") {
            yield { type: "reasoning", text: (chunk.content_block as any).thinking ?? "" };
          } else if (chunk.content_block.type === "tool_use") {
            yield {
              type: "tool_call_partial",
              index: chunk.index,
              id: chunk.content_block.id,
              name: chunk.content_block.name,
              arguments: undefined,
            };
          }
          break;

        case "content_block_delta":
          if (chunk.delta.type === "text_delta") {
            yield { type: "text", text: chunk.delta.text };
          } else if (chunk.delta.type === "thinking_delta") {
            yield { type: "reasoning", text: (chunk.delta as any).thinking ?? "" };
          } else if (chunk.delta.type === "input_json_delta") {
            yield {
              type: "tool_call_partial",
              index: chunk.index,
              id: undefined,
              name: undefined,
              arguments: chunk.delta.partial_json,
            };
          }
          break;

        case "message_delta":
          outputTokens += chunk.usage.output_tokens ?? 0;
          yield {
            type: "usage",
            inputTokens: 0,
            outputTokens: chunk.usage.output_tokens ?? 0,
          };
          break;
      }
    }
  }

  getModel() {
    return {
      id: this.modelId,
      info: {
        maxTokens: 8192,
        contextWindow: 200000,
        supportsTools: true,
        supportsStreaming: true,
      } satisfies ModelInfo,
    };
  }
}
