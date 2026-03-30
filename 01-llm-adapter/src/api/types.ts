/**
 * Core types for the LLM adapter layer.
 *
 * Design mirrors Roo-Code's approach:
 * - Messages use Anthropic format as internal standard (highest expressiveness)
 * - Tools use OpenAI format as internal standard (de facto standard)
 * - Stream output uses a custom flat union type (ApiStreamChunk)
 *
 * Reference: Roo-Code-main/src/api/index.ts + src/api/transform/stream.ts
 */

import { Anthropic } from "@anthropic-ai/sdk";
import OpenAI from "openai";

// ============================================================
// Stream output types (unified output format)
// Reference: Roo-Code-main/src/api/transform/stream.ts
// ============================================================

export type ApiStream = AsyncGenerator<ApiStreamChunk>;

export type ApiStreamChunk =
  | ApiStreamTextChunk
  | ApiStreamReasoningChunk
  | ApiStreamUsageChunk
  | ApiStreamToolCallPartialChunk
  | ApiStreamToolCallEndChunk
  | ApiStreamToolCallChunk
  | ApiStreamError;

export interface ApiStreamTextChunk {
  type: "text";
  text: string;
}

export interface ApiStreamReasoningChunk {
  type: "reasoning";
  text: string;
}

export interface ApiStreamUsageChunk {
  type: "usage";
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens?: number;
  cacheReadTokens?: number;
  totalCost?: number;
}

export interface ApiStreamToolCallPartialChunk {
  type: "tool_call_partial";
  index: number;
  id?: string;
  name?: string;
  arguments?: string;
}

export interface ApiStreamToolCallEndChunk {
  type: "tool_call_end";
  id: string;
}

export interface ApiStreamToolCallChunk {
  type: "tool_call";
  id: string;
  name: string;
  arguments: string;
}

export interface ApiStreamError {
  type: "error";
  error: string;
  message: string;
}

// ============================================================
// ApiHandler interface (the "contract")
// Reference: Roo-Code-main/src/api/index.ts:91-109
// ============================================================

export interface ApiHandlerMetadata {
  tools?: OpenAI.Chat.ChatCompletionTool[];
  tool_choice?: OpenAI.Chat.ChatCompletionCreateParams["tool_choice"];
}

export interface ApiHandler {
  /**
   * Send messages to the LLM and get a streaming response.
   * Messages are always in Anthropic format (internal standard).
   * Tools are always in OpenAI format (de facto standard).
   */
  createMessage(
    systemPrompt: string,
    messages: Anthropic.Messages.MessageParam[],
    metadata?: ApiHandlerMetadata,
  ): ApiStream;

  /** Get the current model's ID and info. */
  getModel(): { id: string; info: ModelInfo };
}

// ============================================================
// Model and Provider types
// ============================================================

export interface ModelInfo {
  maxTokens: number;
  contextWindow: number;
  supportsTools: boolean;
  supportsStreaming: boolean;
}

export type ProviderType = "deepseek" | "glm" | "claude";

export interface ProviderSettings {
  provider: ProviderType;
  // SiliconFlow 统一代理
  siliconflowApiKey?: string;
  siliconflowBaseUrl?: string;
  // Claude 中转 (Anthropic 原生协议)
  claudeApiKey?: string;
  claudeBaseUrl?: string;
  claudeModelId?: string;
  // 各模型 ID（可覆盖默认值）
  deepseekModelId?: string;
  glmModelId?: string;
}
