# LLM 适配层 Demo

一个最小化的 TypeScript 项目，演示多 LLM 厂商的**适配器模式**，灵感来自 [Roo-Code](https://github.com/RooCodeInc/Roo-Code) 的适配层设计。

## 这个 Demo 展示什么

用最少的代码，复现 Roo-Code 17,500 行适配层的**核心设计**：

1. **统一接口** — `ApiHandler` 接口，所有厂商实现同一个合约
2. **内部标准** — 消息用 Anthropic 格式（表达力最强），工具用 OpenAI 格式（事实标准）
3. **格式翻译** — `convertToOpenAiMessages()` 处理消息结构差异
4. **统一流输出** — 所有厂商输出相同的 `ApiStreamChunk` 类型
5. **工厂模式** — `buildApiHandler()` 根据配置创建对应的 Handler
6. **热切换** — 切换厂商零成本，只需重新创建 Handler

## 支持的模型

| 厂商 | 模型 | API 协议 | 代理 |
|------|------|----------|------|
| DeepSeek | deepseek-ai/DeepSeek-V3.2 | OpenAI 兼容 | SiliconFlow |
| GLM (智谱清言) | Pro/zai-org/GLM-4.7 | OpenAI 兼容 | SiliconFlow |
| Claude | claude-sonnet-4-20250514 | Anthropic 原生 | 独立中转 |

**关键设计点**：DeepSeek、GLM 都走 OpenAI 兼容协议，共用同一个 `OpenAiHandler`，只有 modelId 不同。Claude 走 Anthropic 原生协议，使用独立的 `AnthropicHandler`。这正好体现了 Roo-Code 的适配器架构。

## 架构

```
调用者代码
  │
  ├─ buildApiHandler(config)     ← 工厂函数，根据 provider 创建 Handler
  │
  └─ handler.createMessage(prompt, messages, tools)
      │
      ├── [OpenAI Handler]  ← DeepSeek / GLM 共用
      │   ├── convertToOpenAiMessages() (Anthropic → OpenAI 消息格式)
      │   ├── convertToolsForOpenAI() (工具 strict mode)
      │   ├── 用不同 modelId 调用 SiliconFlow API
      │   └── yield ApiStreamChunk (统一输出)
      │
      └── [Anthropic Handler]  ← Claude 专用
          ├── 消息无需转换（本身就是内部标准）
          ├── convertOpenAIToolsToAnthropic() (工具格式转换)
          └── yield ApiStreamChunk (同样的统一输出！)
```

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 配置 API Key
cp .env.example .env
# 编辑 .env，填入你的 SiliconFlow API Key 和 Claude 代理 Key

# 3. 运行（通过 LLM_PROVIDER 切换厂商）
LLM_PROVIDER=deepseek npm start
LLM_PROVIDER=glm npm start
LLM_PROVIDER=claude npm start
```

## 项目结构

```
src/
├── index.ts                    ← 入口：3 个 Demo（对话、工具调用、热切换）
├── api/
│   ├── types.ts                ← ApiHandler + ApiStreamChunk（统一类型定义）
│   ├── factory.ts              ← buildApiHandler（工厂函数）
│   ├── providers/
│   │   ├── base-provider.ts    ← 抽象基类（工具 schema 转换）
│   │   ├── openai.ts           ← OpenAI 兼容 Handler（DeepSeek/GLM 共用）
│   │   └── anthropic.ts        ← Anthropic 原生 Handler（Claude 专用）
│   └── transform/
│       └── openai-format.ts    ← Anthropic → OpenAI 消息格式转换
└── tools/
    └── weather.ts              ← 示例工具定义
```

## 核心设计决策（来自 Roo-Code）

| 决策 | 选择 | 原因 |
|------|------|------|
| 消息标准 | Anthropic 格式 | 表达力最强，从高到低转换无损 |
| 工具标准 | OpenAI 格式 | 事实标准，兼容性最广 |
| 流接口 | AsyncGenerator | 天然适配流式场景，内建取消机制 |
| 代码复用 | 继承（≤3 层） | 大部分厂商差异极小 |
| 创建方式 | 工厂函数（switch） | 编译期已知，足够简单 |

## 三个 Demo

### Demo 1：简单对话
发送一个问题，流式获取回答。展示同一套消费代码适用于所有厂商。

### Demo 2：工具调用
适配器的**核心价值**：
- 第一轮：问天气 → LLM 调用 `get_weather` 工具
- 第二轮：返回工具结果 → LLM 给出最终回答
- 消息格式内部始终是 Anthropic 格式，Handler 负责转换为各厂商需要的格式

### Demo 3：热切换
演示切换厂商只需 `buildApiHandler(newConfig)` 一行代码，零成本，无需清理。

## 如何添加新厂商

如果 API 兼容 OpenAI 协议（国产大模型基本都兼容），只需在 `factory.ts` 加一个 case：

```typescript
case "your-provider":
  return new OpenAiHandler({
    apiKey: "your-key",
    baseUrl: "https://api.your-provider.com/v1",
    modelId: "your-model-id",
  });
```

如果厂商有独立 SDK（如 Anthropic），实现 `ApiHandler` 接口：

```typescript
class MyProviderHandler extends BaseProvider {
  async *createMessage(systemPrompt, messages, metadata): ApiStream {
    // 1. 转换消息（Anthropic → 你的格式）
    // 2. 转换工具（OpenAI → 你的格式）
    // 3. 调用你的 SDK
    // 4. yield ApiStreamChunk
  }
}
```

## 参考

- [Roo-Code 源码](https://github.com/RooCodeInc/Roo-Code) — 本 Demo 的灵感来源
- `src/api/types.ts` — ApiHandler 接口 + ApiStreamChunk 类型定义
- `src/api/factory.ts` — buildApiHandler 工厂函数
- `src/api/transform/openai-format.ts` — 核心消息转换（生产版 509 行）
- `src/api/providers/openai.ts` — OpenAI 兼容 Handler
- `src/api/providers/anthropic.ts` — Anthropic 原生 Handler

## License

MIT
