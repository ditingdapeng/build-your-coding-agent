/**
 * Factory function that creates the appropriate handler based on provider settings.
 *
 * DeepSeek, GLM 走 SiliconFlow (OpenAI 兼容协议)，共用同一个 baseURL 和 API Key。
 * Claude 走 Anthropic 原生协议，独立的 baseURL 和 API Key。
 *
 * 这正好体现了适配器模式的核心价值：
 * - OpenAI 兼容族：同一个 Handler，不同 modelId
 * - Anthropic 族：独立 Handler，独立协议
 * - 调用者完全无感
 *
 * Reference: Roo-Code's buildApiHandler switch-case with 25 providers.
 */

import type { ApiHandler, ProviderSettings } from "./types.js";
import { AnthropicHandler } from "./providers/anthropic.js";
import { OpenAiHandler } from "./providers/openai.js";

export function buildApiHandler(settings: ProviderSettings): ApiHandler {
  const siliconflowBase = settings.siliconflowBaseUrl ?? "https://api.siliconflow.cn/v1";
  const siliconflowKey = settings.siliconflowApiKey ?? "";

  switch (settings.provider) {
    case "deepseek":
      if (!siliconflowKey) throw new Error("Missing SILICONFLOW_API_KEY for DeepSeek provider");
      return new OpenAiHandler({
        apiKey: siliconflowKey,
        baseUrl: siliconflowBase,
        modelId: settings.deepseekModelId ?? "deepseek-ai/DeepSeek-V3.2",
      });

    case "glm":
      if (!siliconflowKey) throw new Error("Missing SILICONFLOW_API_KEY for GLM provider");
      return new OpenAiHandler({
        apiKey: siliconflowKey,
        baseUrl: siliconflowBase,
        modelId: settings.glmModelId ?? "Pro/zai-org/GLM-4.7",
      });

    case "claude":
      if (!settings.claudeApiKey) throw new Error("Missing CLAUDE_API_KEY for Claude provider");
      return new AnthropicHandler({
        apiKey: settings.claudeApiKey,
        baseUrl: settings.claudeBaseUrl,
        modelId: settings.claudeModelId ?? "claude-sonnet-4-20250514",
      });

    default:
      return new OpenAiHandler({
        apiKey: siliconflowKey,
        baseUrl: siliconflowBase,
        modelId: settings.deepseekModelId ?? "deepseek-ai/DeepSeek-V3.2",
      });
  }
}
