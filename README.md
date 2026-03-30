# Build Your Coding Agent

从零构建一个 Coding Agent —— 每章一个可运行的模块，最终拼成完整的 AI 编程助手。

## 系列目录

| 章节 | 主题 | 状态 |
|------|------|------|
| [01-llm-adapter](./01-llm-adapter/) | 多 LLM 适配层：一套代码对接 Claude / DeepSeek / GLM | ✅ 已完成 |
| 02-agent-loop | Agent 核心循环 | 🚧 规划中 |
| 03-tool-management | 工具管理与执行 | 🚧 规划中 |
| ... | 更多章节持续更新 | |

## 设计理念

- **每章独立可运行** —— 不需要读完全系列就能跑起来
- **最终可组合** —— 所有章节的模块通过标准接口对接，拼成完整 Agent
- **源码即文档** —— 关键设计决策直接写在代码注释中
- **灵感来源** —— 每个模块的设计参考了 [Roo-Code](https://github.com/RooVetGit/Roo-Code) 的生产级实现

## 快速开始

```bash
# 从第一章开始
cd 01-llm-adapter
cp .env.example .env
# 编辑 .env，填入你的 API Key
npm install
npm start
```

## License

MIT
