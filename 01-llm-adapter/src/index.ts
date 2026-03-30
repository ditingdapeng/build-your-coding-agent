/**
 * LLM Adapter Demo — Entry Point
 *
 * Demonstrates the adapter pattern inspired by Roo-Code:
 * 1. Build a handler using the factory function
 * 2. Send messages in Anthropic format (internal standard)
 * 3. Consume the unified ApiStreamChunk output
 * 4. Handle tool calls seamlessly regardless of provider
 *
 * Usage:
 *   cp .env.example .env
 *   # Edit .env with your API keys
 *   npm install
 *   npm start
 */

import "dotenv/config";
import { Anthropic } from "@anthropic-ai/sdk";
import { buildApiHandler } from "./api/factory.js";
import type { ProviderSettings } from "./api/types.js";
import { weatherTool, executeWeatherTool } from "./tools/weather.js";

// ============================================================
// Configuration
// ============================================================

const settings: ProviderSettings = {
  provider: (process.env.LLM_PROVIDER as "deepseek" | "glm" | "claude") ?? "deepseek",
  // SiliconFlow (DeepSeek/GLM 共用)
  siliconflowApiKey: process.env.SILICONFLOW_API_KEY,
  siliconflowBaseUrl: process.env.SILICONFLOW_BASE_URL,
  deepseekModelId: process.env.DEEPSEEK_MODEL_ID,
  glmModelId: process.env.GLM_MODEL_ID,
  // Claude (Anthropic 原生协议)
  claudeApiKey: process.env.CLAUDE_API_KEY,
  claudeBaseUrl: process.env.CLAUDE_BASE_URL,
  claudeModelId: process.env.CLAUDE_MODEL_ID,
};

// ============================================================
// Demo: Simple text completion (no tools)
// ============================================================

async function demoSimpleChat() {
  console.log("\n" + "=".repeat(60));
  console.log(`Demo 1: Simple Chat (Provider: ${settings.provider})`);
  console.log("=".repeat(60));

  const handler = buildApiHandler(settings);
  const model = handler.getModel();
  console.log(`Model: ${model.id}`);

  // Messages are ALWAYS in Anthropic format — this is the internal standard
  const messages: Anthropic.Messages.MessageParam[] = [
    {
      role: "user",
      content: [{ type: "text", text: "What is 2 + 2? Reply in one sentence." }],
    },
  ];

  console.log("\nStreaming response:");
  process.stdout.write("  ");

  // Consume the unified ApiStreamChunk — same format regardless of provider
  const stream = handler.createMessage("You are a helpful assistant.", messages);

  for await (const chunk of stream) {
    switch (chunk.type) {
      case "text":
        process.stdout.write(chunk.text);
        break;
      case "reasoning":
        process.stdout.write(`[thinking: ${chunk.text}]`);
        break;
      case "usage":
        if (chunk.inputTokens > 0 || chunk.outputTokens > 0) {
          console.log(
            `\n  [Usage: ${chunk.inputTokens} input, ${chunk.outputTokens} output tokens]`,
          );
        }
        break;
    }
  }
  console.log();
}

// ============================================================
// Demo: Tool calling (the core adapter value)
// ============================================================

async function demoToolCalling() {
  console.log("\n" + "=".repeat(60));
  console.log(`Demo 2: Tool Calling (Provider: ${settings.provider})`);
  console.log("=".repeat(60));

  const handler = buildApiHandler(settings);

  // Round 1: Ask about weather, provide the tool
  console.log("\n--- Round 1: User asks about weather ---");

  const messages: Anthropic.Messages.MessageParam[] = [
    {
      role: "user",
      content: [{ type: "text", text: "What's the weather in London right now?" }],
    },
  ];

  const stream = handler.createMessage(
    "You are a helpful assistant. Use the get_weather tool to answer weather questions.",
    messages,
    { tools: [weatherTool] },
  );

  // Collect tool calls from the stream
  let responseText = "";
  const toolCalls: Map<number, { id: string; name: string; arguments: string }> = new Map();

  for await (const chunk of stream) {
    switch (chunk.type) {
      case "text":
        responseText += chunk.text;
        process.stdout.write(chunk.text);
        break;
      case "tool_call_partial": {
        if (!toolCalls.has(chunk.index)) {
          toolCalls.set(chunk.index, { id: "", name: "", arguments: "" });
        }
        const tc = toolCalls.get(chunk.index)!;
        if (chunk.id) tc.id = chunk.id;
        if (chunk.name) tc.name = chunk.name;
        if (chunk.arguments) tc.arguments += chunk.arguments;
        break;
      }
      case "tool_call": {
        // Non-streaming tool call (complete in one chunk)
        toolCalls.set(toolCalls.size, {
          id: chunk.id,
          name: chunk.name,
          arguments: chunk.arguments,
        });
        break;
      }
      case "usage":
        if (chunk.inputTokens > 0) {
          console.log(
            `\n  [Usage: ${chunk.inputTokens} input, ${chunk.outputTokens} output tokens]`,
          );
        }
        break;
    }
  }

  if (toolCalls.size === 0) {
    console.log("\n  (No tool calls made — model answered directly)");
    return;
  }

  // Execute tool calls
  console.log(`\n\n--- Tool calls detected: ${toolCalls.size} ---`);

  // Build the assistant message with tool_use blocks (Anthropic format)
  const assistantContent: Anthropic.Messages.ContentBlockParam[] = [];
  if (responseText) {
    assistantContent.push({ type: "text", text: responseText });
  }

  const toolResults: Anthropic.Messages.ToolResultBlockParam[] = [];

  for (const [, tc] of toolCalls) {
    console.log(`  Calling ${tc.name}(${tc.arguments})`);

    // Add tool_use to assistant message
    assistantContent.push({
      type: "tool_use",
      id: tc.id,
      name: tc.name,
      input: JSON.parse(tc.arguments || "{}"),
    });

    // Execute the tool
    const result = executeWeatherTool(JSON.parse(tc.arguments || "{}"));
    console.log(`  Result: ${result}`);

    toolResults.push({
      type: "tool_result",
      tool_use_id: tc.id,
      content: result,
    });
  }

  // Round 2: Feed tool results back
  // This is where the adapter shines — the messages are ALWAYS Anthropic format,
  // and the handler converts them to whatever the provider needs
  console.log("\n--- Round 2: Feed tool results back ---");

  const round2Messages: Anthropic.Messages.MessageParam[] = [
    ...messages,
    { role: "assistant", content: assistantContent },
    {
      role: "user",
      content: [
        ...toolResults,
        { type: "text", text: `<environment_details>\nCurrent time: ${new Date().toISOString()}\n</environment_details>` },
      ],
    },
  ];

  const stream2 = handler.createMessage(
    "You are a helpful assistant. Use the get_weather tool to answer weather questions.",
    round2Messages,
    { tools: [weatherTool] },
  );

  process.stdout.write("  ");
  for await (const chunk of stream2) {
    if (chunk.type === "text") {
      process.stdout.write(chunk.text);
    } else if (chunk.type === "usage" && chunk.inputTokens > 0) {
      console.log(
        `\n  [Usage: ${chunk.inputTokens} input, ${chunk.outputTokens} output tokens]`,
      );
    }
  }
  console.log();
}

// ============================================================
// Demo: Hot-swap providers mid-conversation
// ============================================================

async function demoHotSwap() {
  console.log("\n" + "=".repeat(60));
  console.log("Demo 3: Hot-swap Provider (simulated)");
  console.log("=".repeat(60));

  // This demonstrates that switching providers is just calling buildApiHandler again
  // Reference: Roo-Code-main Task.ts updateApiConfiguration
  const handler1 = buildApiHandler(settings);
  console.log(`Current provider: ${settings.provider}, model: ${handler1.getModel().id}`);

  // Simulate switching — in Roo-Code this is one line:
  //   this.api = buildApiHandler(newConfig)
  const providers = ["deepseek", "glm", "claude"] as const;
  const otherProvider = providers.find((p) => p !== settings.provider) ?? "deepseek";
  console.log(`\nSwitching to: ${otherProvider}`);
  console.log("  (In Roo-Code, this is just: this.api = buildApiHandler(newConfig))");
  console.log("  (No dispose needed — old handler is garbage collected)");
  console.log("  (Hot-swap cost: ZERO)");
}

// ============================================================
// Main
// ============================================================

async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║   LLM Adapter Demo                              ║");
  console.log("║   Inspired by Roo-Code's Adapter Layer          ║");
  console.log("╚══════════════════════════════════════════════════╝");

  try {
    await demoSimpleChat();
    await demoToolCalling();
    await demoHotSwap();
  } catch (error) {
    if (error instanceof Error) {
      console.error(`\nError: ${error.message}`);
      if (error.message.includes("API key")) {
        console.error("Please set your API key in .env file (see .env.example)");
      }
    } else {
      console.error("\nUnknown error:", error);
    }
    process.exit(1);
  }

  console.log("\n" + "=".repeat(60));
  console.log("All demos completed!");
  console.log("=".repeat(60));
}

main();
