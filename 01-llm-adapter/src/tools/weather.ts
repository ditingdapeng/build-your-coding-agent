/**
 * Example tool definitions in OpenAI format (the internal standard).
 *
 * In Roo-Code, tools are defined in OpenAI's ChatCompletionTool format
 * and converted to other formats (Anthropic, Gemini, etc.) by each handler.
 */

import OpenAI from "openai";

export const weatherTool: OpenAI.Chat.ChatCompletionTool = {
  type: "function",
  function: {
    name: "get_weather",
    description: "Get the current weather for a city",
    parameters: {
      type: "object",
      properties: {
        city: {
          type: "string",
          description: "The city name, e.g. 'London', 'Tokyo'",
        },
      },
      required: ["city"],
    },
  },
};

/**
 * Simulate executing the weather tool.
 * In a real agent, this would call a weather API.
 */
export function executeWeatherTool(args: { city: string }): string {
  const weatherData: Record<string, string> = {
    london: "London: 18°C, Partly Cloudy",
    tokyo: "Tokyo: 24°C, Sunny",
    beijing: "Beijing: 22°C, Hazy",
    "new york": "New York: 15°C, Rainy",
  };

  const key = args.city.toLowerCase();
  return weatherData[key] ?? `${args.city}: Weather data not available`;
}
