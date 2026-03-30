/**
 * Abstract base class for all providers.
 *
 * Reference: Roo-Code-main/src/api/providers/base-provider.ts
 *
 * Provides:
 * - Tool schema conversion for OpenAI strict mode
 * - Abstract methods that concrete handlers must implement
 */

import type { Anthropic } from "@anthropic-ai/sdk";
import type {
  ApiHandler,
  ApiHandlerMetadata,
  ApiStream,
  ModelInfo,
} from "../types.js";

export abstract class BaseProvider implements ApiHandler {
  abstract createMessage(
    systemPrompt: string,
    messages: Anthropic.Messages.MessageParam[],
    metadata?: ApiHandlerMetadata,
  ): ApiStream;

  abstract getModel(): { id: string; info: ModelInfo };

  /**
   * Convert tool schema for OpenAI strict mode.
   * Reference: Roo-Code-main/src/api/providers/base-provider.ts:63-106
   */
  protected convertToolSchemaForOpenAI(schema: any): any {
    if (!schema || typeof schema !== "object" || schema.type !== "object") {
      return schema;
    }

    const result = { ...schema };
    result.additionalProperties = false;

    if (result.properties) {
      const allKeys = Object.keys(result.properties);
      result.required = allKeys;

      const newProps = { ...result.properties };
      for (const key of allKeys) {
        const prop = newProps[key];
        if (prop && Array.isArray(prop.type) && prop.type.includes("null")) {
          const nonNullTypes = prop.type.filter((t: string) => t !== "null");
          prop.type = nonNullTypes.length === 1 ? nonNullTypes[0] : nonNullTypes;
        }
        if (prop && prop.type === "object") {
          newProps[key] = this.convertToolSchemaForOpenAI(prop);
        }
      }
      result.properties = newProps;
    }

    return result;
  }

  /**
   * Convert tools array for OpenAI strict mode.
   * Reference: Roo-Code-main/src/api/providers/base-provider.ts:27-52
   */
  protected convertToolsForOpenAI(tools: any[] | undefined): any[] | undefined {
    if (!tools) return undefined;

    return tools.map((tool) => {
      if (tool.type !== "function") return tool;
      return {
        ...tool,
        function: {
          ...tool.function,
          strict: true,
          parameters: this.convertToolSchemaForOpenAI(tool.function.parameters),
        },
      };
    });
  }
}
