# 多平台 CLI HUD 工具开发参考

基于 claude-hud 项目分析，面向 Gemini CLI 和 OpenAI Codex CLI 的 HUD 工具开发指南。

---

## 一、三平台 statusline 能力对比

### 1. Claude Code — 最成熟

| 维度 | 详情 |
|------|------|
| **statusline API** | 原生支持，在 `~/.claude/settings.json` 中配置 `statusLine` 字段 |
| **数据传递** | 每 ~300ms 通过 stdin 传入 JSON（model、context_window、transcript_path、cwd） |
| **token 数据** | 原生精确值：`context_window.current_usage.input_tokens` / `context_window.context_window_size` |
| **工具/代理活动** | 通过 `transcript_path` 指向的 JSONL 文件解析 `tool_use`/`tool_result`/`Task`/`TodoWrite` 事件 |
| **插件分发** | Plugin marketplace：`/plugin marketplace add` → `/plugin install` |
| **配置位置** | `~/.claude/settings.json` |
| **实现语言** | Node.js / TypeScript |

### 2. OpenAI Codex CLI — 内建 statusline + 自定义扩展

| 维度 | 详情 |
|------|------|
| **statusline API** | 内建 `/statusline` 命令，支持可配置的 footer items |
| **自定义 statusline** | 支持外部命令：通过 stdin 接收 JSON（session_id、cwd、model、context_window）, stdout 第一行作为渲染内容 |
| **内置 items** | `model-with-reasoning`, `context-remaining`, `context-used`, `context-window-size`, `git-branch`, `current-dir`, `project-root`, `fast-mode`, `model-name`, `session-id`, `used-tokens`, `total-input-tokens`, `total-output-tokens`, `codex-version` |
| **token 数据** | 内建 items 有精确值；自定义命令通过 stdin JSON 接收 |
| **配置位置** | `~/.codex/config.toml` 中 `[tui]` 部分的 `status_line` 数组 |
| **session 数据** | `~/.codex/sessions/` 和 `~/.codex/history.jsonl` |
| **实现语言** | Rust (TUI 本体) + 外部命令可以是任意语言 |
| **分发方式** | Skills 系统（`~/.codex/skills/` 或 `.codex/skills/`）、npm 包 |
| **注意** | Issue #14043 请求完整的自定义 widget API（Rust-native），尚未实现 |

### 3. Gemini CLI — 最有限

| 维度 | 详情 |
|------|------|
| **statusline API** | ❌ 无原生 statusline 插件 API |
| **footer 配置** | 有限：`footerItems`、`hideModelAndContext` 等配置项控制内置 footer 显示 |
| **token 数据** | 仅通过 `/stats` 或 `/stats model` 命令获取 point-in-time 快照 |
| **session 数据** | `/stats session` 显示 duration、tool calls、性能指标 |
| **扩展机制** | Extensions 框架：MCP servers + GEMINI.md + 自定义 .toml 命令 |
| **配置位置** | `~/.gemini/settings.json` |
| **社区需求** | Issue #8191、#12788、#14817 均请求 statusline / token 显示功能，P2 优先级 |

---

## 二、claude-hud 核心架构详解

### 执行模型

```
Claude Code (宿主)
  │  每 ~300ms 启动子进程
  ▼
node dist/index.js
  │
  ├─ stdin.ts ← stdin JSON { model, context_window, transcript_path, cwd }
  │     解析: model.display_name, input_tokens / context_window_size → 百分比
  │
  ├─ transcript.ts ← transcript_path 指向的 JSONL 文件
  │     逐行扫描:
  │     - tool_use blocks → ToolEntry { id, name, target, status:'running' }
  │     - tool_result blocks → 匹配 id, 设 status:'completed'
  │     - Task blocks → AgentEntry { type, model, description, status }
  │     - 最后一个 TodoWrite → TodoItem[] { content, status }
  │
  ├─ config-reader.ts ← 文件系统扫描
  │     - 从 cwd 向上查找 CLAUDE.md 文件 → 计数
  │     - rules/*.md 递归计数
  │     - ~/.claude/settings.json → mcpServers keys + hooks 数组
  │     - .mcp.json → 额外 MCP 计数
  │
  ▼ 聚合到 RenderContext
  │
  ├─ render/session-line.ts  → 始终输出: [模型] ████░░░░░░ 19% | 配置统计 | ⏱️ 时长
  ├─ render/tools-line.ts    → 条件输出: ◐ Edit: auth.ts | ✓ Read ×3
  ├─ render/agents-line.ts   → 条件输出: ◐ explore [haiku]: Finding auth... (2m)
  └─ render/todos-line.ts    → 条件输出: ▸ Fix auth bug (2/5)
  │
  ▼ stdout → Claude Code 在终端输入区下方渲染
```

### 关键接口定义 (src/types.ts)

```typescript
interface StdinData {
  model: { display_name: string };
  context_window: {
    current_usage: { input_tokens: number };
    context_window_size: number;
  };
  transcript_path: string;
  cwd: string;
}

interface ToolEntry {
  id: string;
  name: string;       // Read, Edit, Grep, Glob, etc.
  target?: string;     // 文件路径
  status: 'running' | 'completed';
  startTime: number;
  endTime?: number;
}

interface AgentEntry {
  id: string;
  type: string;       // Explore, Task, etc.
  model?: string;      // haiku, sonnet, etc.
  description: string;
  status: 'running' | 'completed';
  startTime: number;
}

interface TodoItem {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
}

interface TranscriptData {
  tools: ToolEntry[];
  agents: AgentEntry[];
  todos: TodoItem[];
  sessionStart?: number;
}

interface RenderContext {
  stdin: StdinData;
  transcript: TranscriptData;
  config: { claudeMdCount: number; rulesCount: number; mcpCount: number; hooksCount: number };
  duration: number;
}
```

### 渲染逻辑 — context 进度条颜色阈值

| context % | 颜色 | 额外显示 |
|-----------|------|----------|
| < 70%     | 绿色 | 无 |
| 70-85%    | 黄色 | 无 |
| 85-95%    | 红色 | token 明细 (如 184k/200k) |
| > 95%     | 红色 | ⚠️ COMPACT 警告 |

---

## 三、Codex CLI HUD 实现方案

### 方案 A：利用内建自定义 statusline 命令（推荐）

Codex CLI 已支持在 `config.toml` 中配置外部 statusline 命令。该命令通过 stdin 接收会话状态 JSON，stdout 第一行被渲染为 statusline。

**配置方式** (在 `~/.codex/config.toml`):

```toml
[tui]
# 内建 items + 自定义命令混合
status_line = ["model-with-reasoning", "context-remaining", "git-branch"]

# 或使用外部命令（完全自定义）
# 外部命令接收 JSON stdin: { session_id, cwd, model, context_window, workspace }
# stdout 第一行 = statusline 内容（支持 ANSI 转义序列）
```

**stdin JSON 结构** (Codex 传入):

```json
{
  "session_id": "7f9f9a2e-1b3c-...",
  "cwd": "/Users/wenjie/project",
  "model": "gpt-5.4",
  "context_window": { /* token 相关 */ },
  "workspace": { /* 目录信息 */ }
}
```

**实现代码骨架**:

```typescript
// codex-hud/src/index.ts
import { parseStdin } from './stdin';
import { parseTranscript } from './transcript';
import { readConfig } from './config-reader';
import { render } from './render';

async function main() {
  // 1. 解析 Codex 传入的 stdin JSON
  const stdin = await parseStdin();

  // 2. 解析 session transcript（~/.codex/sessions/ 或 history.jsonl）
  const transcript = await parseTranscript(stdin.session_id);

  // 3. 扫描配置（AGENTS.md / .codex/config.toml / MCP servers）
  const config = await readConfig(stdin.cwd);

  // 4. 渲染并输出
  const line = render({ stdin, transcript, config });
  process.stdout.write(line + '\n');
}

main().catch(() => process.exit(0));
```

**数据源映射**:

| claude-hud 数据 | Codex 等价物 | 获取方式 |
|------------------|-------------|----------|
| model.display_name | stdin JSON `model` 字段 | 直接读取 |
| context 百分比 | `context-remaining` 内建 item 或 stdin 中的 context_window | 直接读取或计算 |
| tool activity | `~/.codex/history.jsonl` 或 session transcript | 解析 JSONL |
| agent status | session 中的 subagent 事件 | 解析 transcript |
| MCP count | `~/.codex/config.toml` 中 `[mcp_servers]` | 读 TOML 配置 |
| rules count | `.codex/AGENTS.md` + skills 计数 | 文件扫描 |

### 方案 B：独立 TUI wrapper（适合需要多行显示时）

由于 Codex 的自定义 statusline 只支持单行，如果需要 claude-hud 那样的多行显示，可以：

1. 用 tmux 分屏，在旁边开一个监控面板
2. 通过 `codex exec --json` 的 JSONL 事件流获取实时数据
3. 用 ink (React for CLI) 或 blessed 渲染多行 TUI

---

## 四、Gemini CLI HUD 实现方案

### 方案 A：外部监控进程 + stream-json

```bash
# 启动 Gemini CLI 并捕获事件流
gemini -p "your prompt" --output-format stream-json 2>&1 | your-hud-monitor
```

**限制**: 这种模式仅适用于非交互式 (`-p`) 执行，交互式 TUI 模式下不可用。

### 方案 B：Extension + 自定义 /hud 命令

创建一个 Gemini CLI Extension:

```
gemini-hud-extension/
├── GEMINI.md              # 扩展上下文（指导 Gemini 使用 /hud）
├── gemini-extension.json  # 扩展清单
└── commands/
    └── hud.toml           # 自定义 /hud 命令定义
```

**gemini-extension.json**:
```json
{
  "name": "gemini-hud",
  "version": "0.1.0",
  "description": "Real-time session HUD for Gemini CLI"
}
```

**commands/hud.toml**:
```toml
[command]
description = "Show current session HUD with token usage and context info"
prompt = """
Run /stats model and /stats session, then format the output as a compact HUD:
[Model] ████░░░░░░ XX% | N context files | N MCPs | ⏱️ Nm
"""
```

**限制**: 这只是一个触发式命令（按需执行），不是持续渲染的 statusline。需要等 Google 实现原生 statusline API。

### 方案 C：Hooks + 旁路日志 + 独立 TUI

1. 在 `~/.gemini/settings.json` 中配置 hooks，在工具调用前后写日志
2. 独立进程 tail 日志文件，实时渲染
3. 使用 tmux 分屏显示

---

## 五、统一架构设计建议

如果你要写一个同时支持 Gemini CLI 和 Codex CLI 的工具，建议采用抽象层架构：

```
universal-hud/
├── src/
│   ├── index.ts                # 入口，检测运行环境
│   ├── adapters/
│   │   ├── adapter.ts          # 抽象接口
│   │   ├── codex-adapter.ts    # Codex stdin JSON → 统一数据结构
│   │   └── gemini-adapter.ts   # Gemini /stats 解析 → 统一数据结构
│   ├── types.ts                # 统一的 HudContext 接口
│   ├── config/
│   │   ├── codex-config.ts     # 读 config.toml + .codex/ 目录
│   │   └── gemini-config.ts    # 读 settings.json + GEMINI.md
│   └── render/
│       ├── index.ts            # 渲染协调器
│       ├── session-line.ts     # 通用 session 行渲染
│       ├── tools-line.ts
│       └── colors.ts           # ANSI 颜色工具
├── package.json
└── tsconfig.json
```

### 统一数据接口

```typescript
interface HudContext {
  platform: 'codex' | 'gemini';
  model: string;
  contextUsage: {
    usedTokens: number;
    totalTokens: number;
    percentage: number;
  } | null;          // Gemini 可能拿不到
  tools: ToolActivity[];
  agents: AgentActivity[];
  config: {
    contextFiles: number;   // AGENTS.md / GEMINI.md 计数
    mcpServers: number;
    skills: number;         // Codex skills / Gemini extensions
  };
  duration: number;          // 秒
  gitBranch?: string;
}
```

---

## 六、优先级建议

| 优先级 | 任务 | 原因 |
|--------|------|------|
| P0 | 先做 Codex CLI 版本 | 有原生自定义 statusline 支持，最容易实现 |
| P1 | Codex 的 session transcript 解析 | 从 history.jsonl 提取 tool/agent 活动 |
| P2 | Gemini CLI 的 /hud 命令 Extension | 作为临时方案，按需触发显示 |
| P3 | Gemini 的 statusline 原生支持 | 等 Google 实现 Issue #8191 后再适配 |
| P4 | 统一框架和抽象层 | 当两端都稳定后再做 |

---

## 七、关键参考链接

- claude-hud 源码: https://github.com/jarrodwatts/claude-hud
- claude-hud DeepWiki: https://deepwiki.com/jarrodwatts/claude-hud
- Codex CLI `/statusline` PR: https://github.com/openai/codex/pull/10546
- Codex 自定义 widget API 请求: https://github.com/openai/codex/issues/14043
- Codex 配置参考: https://developers.openai.com/codex/config-reference/
- Codex 配置示例: https://developers.openai.com/codex/config-sample/
- Gemini CLI statusline 请求: https://github.com/google-gemini/gemini-cli/issues/8191
- Gemini CLI token 显示请求: https://github.com/google-gemini/gemini-cli/issues/12788
- Gemini CLI 扩展文档: https://geminicli.com/docs/extensions/
- Gemini CLI 配置参考: https://geminicli.com/docs/reference/configuration/
